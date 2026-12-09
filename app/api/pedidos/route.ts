import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { dayKey, dayLabel } from '@/lib/dates/tenantTime';
import { formatoPesos } from '@/lib/caja/resumen';
import { formatFolio } from '@/lib/quotes/totals';
import { mensajePedido, validarPedidoPublico } from '@/lib/pedidos/logica';
import { sendPedidoWhatsApp } from '@/lib/whatsapp/send';
import { sendPedidoConfirmation } from '@/lib/email/sendPedidoConfirmation';

// La única puerta de escritura de /pedir (db/064). Mismo patrón que
// /api/reservar: service_role, el tenant se resuelve del slug aquí, y el
// body solo aporta variante + cantidad — precios, nombres, visibilidad,
// cupo y stock los decide crear_pedido en una transacción.

// shortcut: limitador en memoria por instancia (igual que /api/reservar);
// el real es Vercel Firewall sobre /api/pedidos.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const requestLog = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (requestLog.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  timestamps.push(now);
  requestLog.set(ip, timestamps);
  return timestamps.length > RATE_LIMIT_MAX_REQUESTS;
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (isRateLimited(ip)) {
    return NextResponse.json({ error: 'Demasiados intentos, espera un momento.' }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 });
  }
  if (typeof body?.slug !== 'string' || !body.slug) {
    return NextResponse.json({ error: 'Faltan datos.' }, { status: 400 });
  }

  const supabase = createAdminClient();
  // `*`: sin db/064 no hay pedidos_enabled y el negocio cuenta como "sin pedidos".
  const { data: tenant } = await supabase.from('tenants').select('*').eq('slug', body.slug).maybeSingle();
  if (!tenant || tenant.pedidos_enabled !== true) {
    return NextResponse.json({ error: 'Este negocio no está recibiendo pedidos.' }, { status: 404 });
  }

  const v = validarPedidoPublico(body, {
    hoy: dayKey(new Date(), tenant.timezone),
    domicilio: tenant.pedidos_domicilio === true,
  });
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const p = v.pedido;

  // Agotado a mano (db/066) no se pide aunque quede stock. Sin db/066 la consulta falla y no bloquea nada.
  const { data: agotados } = await supabase
    .from('pedido_variantes')
    .select('id, pedido_productos!inner(agotado)')
    .eq('tenant_id', tenant.id)
    .eq('pedido_productos.agotado', true)
    .in('id', p.items.map((i) => i.variante_id));
  if (agotados?.length) {
    return NextResponse.json({ error: 'Algo de tu pedido se acaba de agotar. Recarga la página y vuelve a armarlo.' }, { status: 409 });
  }

  const { data, error } = await supabase.rpc('crear_pedido', {
    p_tenant: tenant.id,
    p_nombre: p.nombre,
    p_telefono: p.telefono,
    p_email: p.email,
    p_entrega: p.entrega,
    p_direccion: p.direccion,
    p_fecha: p.fecha,
    p_notas: p.notas,
    p_items: p.items,
  });
  if (error || !data) {
    const conocido = error?.code === 'P0001' || error?.code === 'P0002';
    if (!conocido) console.error('crear_pedido failed', error?.code, error?.message);
    return NextResponse.json({ error: mensajePedido(error?.message ?? '') }, { status: conocido ? 409 : 500 });
  }
  const creado = data as { id: string; folio: number; total_cents: number };

  const cuando = `${dayLabel(p.fecha, new Date(0))} · ${p.entrega === 'domicilio' ? 'A domicilio' : 'Para recoger'}`;

  // Esperados, no en segundo plano: la función puede congelarse al responder.
  // Ninguno de los dos lanza.
  if (p.email) {
    const { data: lineas } = await supabase
      .from('pedido_items')
      .select('producto_nombre, variante_nombre, cantidad, precio_cents')
      .eq('pedido_id', creado.id)
      .eq('tenant_id', tenant.id)
      .order('position');
    await sendPedidoConfirmation({
      customerEmail: p.email,
      customerName: p.nombre,
      businessName: tenant.name,
      folio: creado.folio,
      items: (lineas ?? []).map((l) => ({ producto: l.producto_nombre, variante: l.variante_nombre, cantidad: l.cantidad, precioCents: l.precio_cents })),
      totalCents: creado.total_cents,
      cuando,
    });
  }
  await sendPedidoWhatsApp({
    tenantId: tenant.id,
    whatsappEnabled: tenant.whatsapp_enabled === true,
    pedidoId: creado.id,
    telefono: p.telefono,
    kind: 'pedido_recibido',
    variables: [p.nombre, tenant.name, formatFolio(creado.folio), formatoPesos(creado.total_cents), cuando.replace(' · ', ', ').toLowerCase()],
  });

  return NextResponse.json({ ok: true, folio: creado.folio, total_cents: creado.total_cents });
}
