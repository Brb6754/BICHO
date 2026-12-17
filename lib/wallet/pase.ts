import { createAdminClient } from '@/lib/supabase/admin';
import { estadoTarjeta, textoRegla } from '@/lib/lealtad/tarjeta';
import { REGLA_DEFAULT } from '@/lib/lealtad/datos';
import { tenantLoyaltyCardUrl } from '@/lib/urls';
import { SITE_URL } from '@/lib/seo/sitio';
import { actualizarObjetoGoogle, googleWalletConfig } from './google';

// El pase de wallet de una tarjeta de lealtad (db/047), sin proveedor:
// lo que Google Wallet (google.ts) —y luego Apple Wallet— pintan.
// Cada proveedor traduce este objeto a su formato.

export type Pase = {
  tenantId: string;
  cardId: string;
  negocio: string;
  /** https absoluta: Google la descarga. Sin logo del negocio, el de bicho. */
  logoUrl: string;
  color: string;
  /** Solo el nombre de pila, como la página pública. */
  nombre: string;
  sellos: number;
  requeridos: number;
  completa: boolean;
  premio: string;
  regla: string;
  urlTarjeta: string;
};

/**
 * Arma el pase leyendo con service_role y filtrando TODO por tenantId:
 * una tarjeta de otro negocio devuelve null. Quien llama ya validó que
 * `cardId` es de ese negocio (token + tenant, o requireTenantStaff).
 */
export async function cargarPase(tenantId: string, cardId: string): Promise<Pase | null> {
  const db = createAdminClient();
  const [{ data: tenant }, { data: card }, { data: programa }, { count: sellos }, { data: canjes }] = await Promise.all([
    db.from('tenants').select('slug, name, logo_url, primary_color, lealtad_enabled').eq('id', tenantId).maybeSingle(),
    db.from('loyalty_cards').select('id, token, contacts(name)').eq('id', cardId).eq('tenant_id', tenantId).maybeSingle(),
    db.from('loyalty_programs').select('stamps_required, reward').eq('tenant_id', tenantId).maybeSingle(),
    db.from('loyalty_stamps').select('id', { count: 'exact', head: true }).eq('card_id', cardId).eq('tenant_id', tenantId),
    db.from('loyalty_redemptions').select('stamps_used').eq('card_id', cardId).eq('tenant_id', tenantId),
  ]);
  if (!tenant || !card || tenant.lealtad_enabled !== true) return null;

  const contacto = (Array.isArray(card.contacts) ? card.contacts[0] : card.contacts) as { name: string } | null;
  const requeridos = programa?.stamps_required ?? REGLA_DEFAULT.requeridos;
  const premio = programa?.reward ?? REGLA_DEFAULT.premio;
  const estado = estadoTarjeta(sellos ?? 0, (canjes ?? []).reduce((s, c) => s + c.stamps_used, 0), requeridos);
  return {
    tenantId,
    cardId,
    negocio: tenant.name,
    // Los demos guardan el logo como ruta (/demo/logos/…).
    logoUrl: new URL(tenant.logo_url || '/logo.png', SITE_URL).href,
    color: tenant.primary_color ?? '',
    nombre: (contacto?.name ?? '').split(' ')[0],
    sellos: estado.sellos,
    requeridos: estado.requeridos,
    completa: estado.completa,
    premio,
    regla: textoRegla(requeridos, premio),
    urlTarjeta: tenantLoyaltyCardUrl(tenant.slug, card.token),
  };
}

/**
 * Cambiaron los sellos de una tarjeta: pone al día sus pases guardados.
 * Nunca lanza: sin credenciales no hace nada y un error de Google solo
 * queda en el log; la lealtad sigue funcionando igual.
 */
export async function actualizarPaseWallet(tenantId: string, cardId: string): Promise<void> {
  const google = googleWalletConfig();
  if (!google) return;
  try {
    const pase = await cargarPase(tenantId, cardId);
    // shortcut: un PATCH por cambio aunque la clienta nunca guardó el pase
    // (Google contesta 404 y se ignora). Guardar "guardado" en la base si
    // el volumen de llamadas llega a importar.
    if (pase) await actualizarObjetoGoogle(google, pase);
  } catch (e) {
    console.error('wallet: no se pudo actualizar el pase', cardId, e);
  }
}

/** Igual, para el sello automático que pone el trigger de db/047 al completar una cita. */
export async function actualizarPaseDeCita(tenantId: string, bookingId: string): Promise<void> {
  if (!googleWalletConfig()) return;
  try {
    const db = createAdminClient();
    const { data: booking } = await db
      .from('bookings')
      .select('customers(contact_id)')
      .eq('id', bookingId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    const cliente = (Array.isArray(booking?.customers) ? booking.customers[0] : booking?.customers) as
      | { contact_id: string | null }
      | null
      | undefined;
    if (!cliente?.contact_id) return;
    const { data: card } = await db
      .from('loyalty_cards')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('contact_id', cliente.contact_id)
      .maybeSingle();
    if (card) await actualizarPaseWallet(tenantId, card.id);
  } catch (e) {
    console.error('wallet: no se pudo actualizar el pase de la cita', bookingId, e);
  }
}
