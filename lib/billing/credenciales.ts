import type { SupabaseClient } from '@supabase/supabase-js';
import { descifrarToken } from '@/lib/payments/mpConnectCrypto';

// La única puerta a la llave de facturación de un negocio. Nadie más lee
// `api_key`: desde que los negocios se conectan solos va cifrada, y las
// filas que se llenaron a mano antes siguen en texto plano (`sk_…`).

export type Credencial = {
  organizationId: string | null;
  /** null = falta conectar, o la llave guardada ya no se puede descifrar. */
  apiKey: string | null;
  /** Si lo que se emita es un CFDI real. Lo decide la llave, que es lo que mira Facturapi, y no la columna `live`. */
  live: boolean;
};

// Con qué ambiente se hizo cada factura, en `invoices.provider`. Las de antes
// de esta marca dicen 'facturapi' y son de prueba: nadie había activado nada real.
export const PROVEEDOR_REAL = 'facturapi_live';
export const PROVEEDOR_PRUEBA = 'facturapi_test';
export const esFacturaReal = (provider: string | null | undefined) => provider === PROVEEDOR_REAL;

export async function leerCredencial(db: SupabaseClient, tenantId: string): Promise<Credencial | null> {
  const { data } = await db
    .from('tenant_billing_credentials')
    .select('organization_id, api_key')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (!data) return null;
  const apiKey = abrir(data.api_key, tenantId);
  return { organizationId: data.organization_id ?? null, apiKey, live: apiKey?.startsWith('sk_live_') ?? false };
}

function abrir(guardada: string | null | undefined, tenantId: string): string | null {
  if (!guardada) return null;
  if (guardada.startsWith('sk_')) return guardada;
  try {
    return descifrarToken(guardada);
  } catch {
    console.error('[facturacion] no se pudo descifrar la llave guardada (¿cambió MP_TOKEN_ENC_KEY?)', { tenantId });
    return null;
  }
}
