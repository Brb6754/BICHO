import { Resend } from 'resend';
import { formatoPesos } from '@/lib/caja/resumen';
import { formatFolio } from '@/lib/quotes/totals';
import { nombreLinea } from '@/lib/pedidos/logica';
import { FROM_BOOKINGS, REPLY_TO } from './from';

// Correo de "recibimos tu pedido" (db/064), si el cliente dejó correo.
// Mismo patrón que sendBookingConfirmation: sin RESEND_API_KEY no hace
// nada, nunca lanza (el pedido ya existe en Postgres) y escapa todo lo
// que escribió el cliente.

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendPedidoConfirmation({
  customerEmail,
  customerName,
  businessName,
  folio,
  items,
  totalCents,
  cuando,
}: {
  customerEmail: string;
  customerName: string;
  businessName: string;
  folio: number;
  items: { producto: string; variante: string; cantidad: number; precioCents: number }[];
  totalCents: number;
  /** "sábado 12 de diciembre · Para recoger" (ya armado por quien llama). */
  cuando: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return;

  try {
    const filas = items
      .map(
        (i) =>
          `<tr><td style="padding: 6px 0;">${i.cantidad} × ${escapeHtml(nombreLinea(i.producto, i.variante))}</td><td style="padding: 6px 0; text-align: right;">${formatoPesos(i.cantidad * i.precioCents)}</td></tr>`
      )
      .join('');
    await new Resend(apiKey).emails.send({
      from: FROM_BOOKINGS,
      ...(REPLY_TO ? { replyTo: REPLY_TO } : {}),
      to: customerEmail,
      subject: `Recibimos tu pedido #${formatFolio(folio)} — ${businessName}`,
      html: `
        <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
          <h2 style="margin-bottom: 4px;">¡Recibimos tu pedido!</h2>
          <p style="color: #555;">Hola ${escapeHtml(customerName)}, <strong>${escapeHtml(businessName)}</strong> recibió tu pedido <strong>#${formatFolio(folio)}</strong>. Te avisan por WhatsApp cuando esté listo.</p>
          <p style="color: #555;"><strong>${escapeHtml(cuando)}</strong></p>
          <table style="width: 100%; margin-top: 16px; border-collapse: collapse;">
            ${filas}
            <tr><td style="padding: 10px 0; border-top: 1px solid #eee;"><strong>Total</strong></td><td style="padding: 10px 0; border-top: 1px solid #eee; text-align: right;"><strong>${formatoPesos(totalCents)}</strong></td></tr>
          </table>
          <p style="margin-top: 20px; color: #888; font-size: 13px;">Pagas al recibir o por transferencia; ${escapeHtml(businessName)} te dice cómo.</p>
        </div>
      `,
    });
  } catch (error) {
    console.error('sendPedidoConfirmation failed', error);
  }
}
