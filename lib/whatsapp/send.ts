import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { appointmentWhen } from '@/lib/dates/tenantTime';
import { toE164Mx } from './phone';
import { enviarPlantilla } from './media';
import { avisosEnviadosEsteMes } from './addonStatus';
import { TOPE_AVISOS_WHATSAPP_MES } from '@/lib/billing/planes';

// WhatsApp confirmations and reminders, included in every plan and sent
// from bicho's shared number.
//
// Guards stand between a booking and a charge, in this order:
//   1. the tenant's `whatsapp_enabled` flag — on for everyone (db/063);
//      the admin can still switch a business off as an emergency brake;
//   2. the platform credentials — missing env means "not set up yet",
//      not "error on every booking";
//   3. a phone number that can actually be dialled;
//   4. the template for this kind of message;
//   5. the monthly cap (TOPE_AVISOS_WHATSAPP_MES) — past it the caller
//      falls back to email.
// Each one that stops a send is recorded as `skipped`, so the reason is
// visible later instead of being a message that just never arrived.
//
// Never throws. The booking already exists in Postgres by the time this
// runs; a messaging failure must not take it down.

const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION ?? 'v21.0';

export type WhatsAppKind = 'confirmation' | 'reminder' | 'rescheduled' | 'cancelled' | 'pedido_recibido' | 'pedido_listo';

// Vive en ./phone para poder usarlo desde el navegador (wa.me) sin
// arrastrar el cliente service_role al bundle.
export { toE164Mx };

export async function log(entry: {
  tenantId: string;
  bookingId?: string | null;
  pedidoId?: string | null;
  kind: WhatsAppKind;
  toPhone: string;
  status: 'sent' | 'failed' | 'skipped';
  providerId?: string | null;
  error?: string | null;
}, db?: SupabaseClient) {
  try {
    const admin = db ?? createAdminClient();
    await admin.from('whatsapp_messages').insert({
      tenant_id: entry.tenantId,
      booking_id: entry.bookingId ?? null,
      // Solo si viene: sin db/064 la columna no existe y no debe tumbar el log de citas.
      ...(entry.pedidoId ? { pedido_id: entry.pedidoId } : {}),
      kind: entry.kind,
      to_phone: entry.toPhone,
      status: entry.status,
      provider_id: entry.providerId ?? null,
      error: entry.error ?? null,
    });
  } catch (error) {
    // Losing the log entry is not a reason to lose the message.
    console.error('whatsapp log failed', error);
  }
}

export async function sendBookingWhatsApp({
  tenantId,
  tenantName,
  whatsappEnabled,
  bookingId,
  customerPhone,
  customerName,
  serviceName,
  startsAt,
  timezone,
  manageUrl,
  kind = 'confirmation',
}: {
  tenantId: string;
  tenantName: string;
  // Read from tenants.whatsapp_enabled by the caller, which already has
  // the row — passing it keeps this function from making a second query
  // on every booking just to find out it shouldn't run.
  whatsappEnabled: boolean;
  bookingId?: string | null;
  customerPhone: string;
  customerName: string;
  serviceName: string;
  startsAt: string;
  timezone?: string | null;
  manageUrl: string;
  kind?: WhatsAppKind;
}): Promise<{ status: 'sent' | 'failed' | 'skipped'; reason?: string }> {
  const to = toE164Mx(customerPhone ?? '');

  if (!whatsappEnabled) {
    // Not logged: a business switched off by the admin shouldn't
    // accumulate rows for messages nobody meant to send.
    return { status: 'skipped', reason: 'addon-off' };
  }

  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    await log({ tenantId, bookingId, kind, toPhone: to ?? customerPhone, status: 'skipped', error: 'WhatsApp no configurado en la plataforma' });
    return { status: 'skipped', reason: 'not-configured' };
  }

  if (!to) {
    await log({ tenantId, bookingId, kind, toPhone: customerPhone, status: 'skipped', error: 'Teléfono no utilizable' });
    return { status: 'skipped', reason: 'bad-phone' };
  }

  // Template names and language have to match what Meta approved in the
  // WhatsApp Manager exactly, so they're configuration, not literals.
  const templateName =
    process.env[`WHATSAPP_TEMPLATE_${kind.toUpperCase()}`] ?? process.env.WHATSAPP_TEMPLATE_CONFIRMATION;
  if (!templateName) {
    await log({ tenantId, bookingId, kind, toPhone: to, status: 'skipped', error: `Falta la plantilla para "${kind}"` });
    return { status: 'skipped', reason: 'no-template' };
  }

  if ((await avisosEnviadosEsteMes(createAdminClient(), tenantId)) >= TOPE_AVISOS_WHATSAPP_MES) {
    await log({ tenantId, bookingId, kind, toPhone: to, status: 'skipped', error: `Tope mensual de ${TOPE_AVISOS_WHATSAPP_MES} avisos alcanzado` });
    return { status: 'skipped', reason: 'tope' };
  }

  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: templateName,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG ?? 'es_MX' },
          components: [
            {
              type: 'body',
              // Order matters and must match the approved template's
              // {{1}}..{{5}} placeholders. Documented in
              // WHATSAPP_SETUP.md so the template in Meta and this array
              // can't drift apart silently.
              parameters: [
                { type: 'text', text: customerName },
                { type: 'text', text: tenantName },
                { type: 'text', text: serviceName },
                { type: 'text', text: appointmentWhen(startsAt, timezone) },
                { type: 'text', text: manageUrl },
              ],
            },
          ],
        },
      }),
    });

    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      const message = body?.error?.message ?? `HTTP ${res.status}`;
      await log({ tenantId, bookingId, kind, toPhone: to, status: 'failed', error: String(message).slice(0, 500) });
      console.error('whatsapp send failed', message);
      return { status: 'failed', reason: String(message) };
    }

    await log({
      tenantId,
      bookingId,
      kind,
      toPhone: to,
      status: 'sent',
      providerId: body?.messages?.[0]?.id ?? null,
    });
    return { status: 'sent' };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'error desconocido';
    await log({ tenantId, bookingId, kind, toPhone: to, status: 'failed', error: message.slice(0, 500) });
    console.error('whatsapp send threw', error);
    return { status: 'failed', reason: message };
  }
}

// ── Pedidos (db/064) ─────────────────────────────────────────────────
// Hermana de sendBookingWhatsApp: mismas cerraduras en el mismo orden
// (whatsapp_enabled, credenciales, teléfono, plantilla, tope mensual
// compartido con los avisos de cita) y el mismo log, con pedido_id.
//   pedido_recibido → WHATSAPP_TEMPLATE_PEDIDO_RECIBIDO
//     {{1}} nombre {{2}} negocio {{3}} folio {{4}} total {{5}} fecha y entrega
//   pedido_listo    → WHATSAPP_TEMPLATE_PEDIDO_LISTO
//     {{1}} nombre {{2}} negocio {{3}} folio {{4}} "que pases por él" / "salir a tu domicilio"
// Texto sugerido: WHATSAPP_SETUP.md → "Pedidos". Nunca lanza.
export async function sendPedidoWhatsApp({
  tenantId,
  whatsappEnabled,
  pedidoId,
  telefono,
  kind,
  variables,
}: {
  tenantId: string;
  whatsappEnabled: boolean;
  pedidoId: string;
  telefono: string;
  kind: 'pedido_recibido' | 'pedido_listo';
  variables: string[];
}): Promise<{ status: 'sent' | 'failed' | 'skipped'; reason?: string }> {
  if (!whatsappEnabled) return { status: 'skipped', reason: 'addon-off' };
  const to = toE164Mx(telefono ?? '');
  const base = { tenantId, pedidoId, kind };

  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!process.env.WHATSAPP_ACCESS_TOKEN || !phoneNumberId) {
    await log({ ...base, toPhone: to ?? telefono, status: 'skipped', error: 'WhatsApp no configurado en la plataforma' });
    return { status: 'skipped', reason: 'not-configured' };
  }
  if (!to) {
    await log({ ...base, toPhone: telefono, status: 'skipped', error: 'Teléfono no utilizable' });
    return { status: 'skipped', reason: 'bad-phone' };
  }
  const plantilla = process.env[`WHATSAPP_TEMPLATE_${kind.toUpperCase()}`];
  if (!plantilla) {
    await log({ ...base, toPhone: to, status: 'skipped', error: `Falta la plantilla para "${kind}"` });
    return { status: 'skipped', reason: 'no-template' };
  }
  if ((await avisosEnviadosEsteMes(createAdminClient(), tenantId)) >= TOPE_AVISOS_WHATSAPP_MES) {
    await log({ ...base, toPhone: to, status: 'skipped', error: `Tope mensual de ${TOPE_AVISOS_WHATSAPP_MES} avisos alcanzado` });
    return { status: 'skipped', reason: 'tope' };
  }

  const r = await enviarPlantilla(phoneNumberId, to, plantilla, variables);
  if (!r.ok) {
    const error = (r.error ?? 'error').slice(0, 500);
    await log({ ...base, toPhone: to, status: 'failed', error });
    console.error('whatsapp pedido failed', error);
    return { status: 'failed', reason: error };
  }
  await log({ ...base, toPhone: to, status: 'sent' });
  return { status: 'sent' };
}

// ── Boost de clientes (db/058) ───────────────────────────────────────
// Plantillas de Meta, no texto libre: la clienta no está chateando.
//   vip    → WHATSAPP_TEMPLATE_BOOST_VIP    (UTILITY, aviso de hueco liberado, sin descuento)
//   flojas → WHATSAPP_TEMPLATE_BOOST_FLOJAS (MARKETING, promoción con ventana)
// Variables y texto sugerido: WHATSAPP_SETUP.md → "Boost". Sale del número
// propio del negocio si tiene; si no, del de la plataforma. Nunca lanza;
// quien llama registra el resultado en boost_mensajes (sin el teléfono).
export type BoostEnvio = { status: 'sent' | 'failed' | 'skipped'; reason?: string };

export async function sendBoostWhatsApp(
  tipo: 'vip' | 'flojas',
  phoneNumberIdNegocio: string | null | undefined,
  telefono: string,
  variables: string[]
): Promise<BoostEnvio> {
  const phoneNumberId = phoneNumberIdNegocio || process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!process.env.WHATSAPP_ACCESS_TOKEN || !phoneNumberId) return { status: 'skipped', reason: 'WhatsApp no configurado en la plataforma' };
  const plantilla = process.env[tipo === 'vip' ? 'WHATSAPP_TEMPLATE_BOOST_VIP' : 'WHATSAPP_TEMPLATE_BOOST_FLOJAS'];
  if (!plantilla) return { status: 'skipped', reason: `Falta la plantilla de Boost "${tipo}"` };
  const to = toE164Mx(telefono);
  if (!to) return { status: 'skipped', reason: 'Teléfono no utilizable' };
  const r = await enviarPlantilla(phoneNumberId, to, plantilla, variables);
  return r.ok ? { status: 'sent' } : { status: 'failed', reason: (r.error ?? 'error').slice(0, 300) };
}
