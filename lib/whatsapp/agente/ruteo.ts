import type { SupabaseClient } from '@supabase/supabase-js';
import { planDe } from '@/lib/billing/planes';
import { toE164Mx } from '@/lib/whatsapp/phone';

// ¿A qué negocio le escribe esta persona?
//
//   1. Llegó al número PROPIO de un negocio → ese negocio.
//   2. Llegó al número de la PLATAFORMA:
//      a. el mensaje trae el código del link de la página de reservas
//         (wa.me/<num>?text=Hola%20<slug>) → ese negocio, aunque antes
//         haya hablado con otro;
//      b. si no, lo más reciente entre: la conversación de ese teléfono
//         EN ESE número, y el último aviso (confirmación/recordatorio)
//         que bicho le mandó (whatsapp_messages, db/021). Así quien
//         contesta a su confirmación cae en el negocio de esa cita;
//      c. si no, no se sabe: se le pregunta.
//   3. Llegó a un número que no es ninguno de los dos → se ignora.

export type TenantAgente = {
  id: string;
  slug: string;
  name: string;
  timezone: string | null;
  plan?: string | null;
  agente_whatsapp_enabled?: boolean | null;
  whatsapp_phone_number_id?: string | null;
  direccion?: string | null;
  page_blocks?: unknown;
  // Add-on Cotiza por WhatsApp (db/057) y los módulos de los que depende.
  quotes_enabled?: boolean | null;
  facturacion_enabled?: boolean | null;
  cotiza_whatsapp_enabled?: boolean | null;
  cotiza_confirmar_facturas?: boolean | null;
};

export type Ruteo =
  | { tipo: 'tenant'; tenant: TenantAgente; porPlataforma: boolean }
  | { tipo: 'sin_resolver' }
  | { tipo: 'ignorar' };

/** Add-on del plan Pro: el switch prendido Y el plan Pro, las dos cosas. */
export function planPermiteAgente(plan: unknown): boolean {
  return planDe(plan) === 'pro';
}

export function agenteDisponible(t: Pick<TenantAgente, 'plan' | 'agente_whatsapp_enabled'>): boolean {
  return t.agente_whatsapp_enabled === true && planPermiteAgente(t.plan);
}

/**
 * Add-on "Cotiza, cobra y factura por WhatsApp": switch + plan Pro +
 * cotizaciones prendidas, y SOLO en el número propio del negocio (en el
 * número compartido de bicho la conversación no es "del negocio").
 */
export function cotizaDisponible(
  t: Pick<TenantAgente, 'plan' | 'cotiza_whatsapp_enabled' | 'quotes_enabled'>,
  porPlataforma: boolean
): boolean {
  return !porPlataforma && t.cotiza_whatsapp_enabled === true && t.quotes_enabled === true && planPermiteAgente(t.plan);
}

const RE_CODIGO = /^\s*hola\s+([a-z0-9][a-z0-9-]{0,62})(?![a-z0-9-])/i;

/** "Hola salon-maria" → "salon-maria". Cualquier otra cosa → null. */
export function slugDelCodigo(texto: string | null | undefined): string | null {
  const m = RE_CODIGO.exec(texto ?? '');
  return m ? m[1].toLowerCase() : null;
}

export async function resolverTenant(
  db: SupabaseClient,
  { phoneNumberId, from, texto }: { phoneNumberId: string; from: string; texto: string | null }
): Promise<Ruteo> {
  const { data: propio } = await db.from('tenants').select('*').eq('whatsapp_phone_number_id', phoneNumberId).maybeSingle();
  if (propio) return { tipo: 'tenant', tenant: propio as TenantAgente, porPlataforma: false };

  const plataforma = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!plataforma || phoneNumberId !== plataforma) return { tipo: 'ignorar' };

  const slug = slugDelCodigo(texto);
  if (slug) {
    const { data } = await db.from('tenants').select('*').eq('slug', slug).maybeSingle();
    if (data) return { tipo: 'tenant', tenant: data as TenantAgente, porPlataforma: true };
  }

  const { data: previa } = await db
    .from('whatsapp_conversaciones')
    .select('tenant_id, last_message_at')
    .eq('telefono', from)
    .eq('phone_number_id', phoneNumberId)
    .order('last_message_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  // Se lee el log de envíos y no se escribe una conversación al mandar:
  // Meta manda `from` como 521… y el log guarda 52… (toE164Mx), y el log
  // ya existe con o sin db/056. Sin la tabla, `aviso` llega null.
  const { data: aviso } = await db
    .from('whatsapp_messages')
    .select('tenant_id, created_at')
    .eq('to_phone', toE164Mx(from) ?? from)
    .eq('status', 'sent')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const tenantId =
    aviso?.tenant_id && (!previa?.tenant_id || Date.parse(String(aviso.created_at)) > Date.parse(String(previa.last_message_at)))
      ? aviso.tenant_id
      : previa?.tenant_id;
  if (tenantId) {
    const { data } = await db.from('tenants').select('*').eq('id', tenantId).maybeSingle();
    if (data) return { tipo: 'tenant', tenant: data as TenantAgente, porPlataforma: true };
  }

  return { tipo: 'sin_resolver' };
}
