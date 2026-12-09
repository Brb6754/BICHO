import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { acceptsNewBookings } from '@/lib/billing/trial';
import { resolveContact } from '@/lib/contacts/resolve';
import { longDate } from '@/lib/dates/tenantTime';
import { cargarConfig } from '@/lib/ruleta/datos';
import { elegirPremio, nuevoCodigo, pesoTotal, proximoGiro, validarGiro, venceEl } from '@/lib/ruleta/logica';

// La única puerta de /ruleta (db/065). Mismo patrón que /api/reservar:
// service_role, el tenant se resuelve del slug aquí, y el body solo
// aporta nombre + WhatsApp. El PREMIO SE ELIGE AQUÍ, con crypto: el
// navegador solo anima hacia el id que le devolvemos.

// shortcut: limitador en memoria por instancia (igual que /api/reservar);
// el real es Vercel Firewall sobre /api/ruleta.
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

const NO_HAY = 'Esta ruleta no está disponible ahorita.';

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
  if (typeof body?.slug !== 'string' || !body.slug || body.slug.length > 63) {
    return NextResponse.json({ error: 'Faltan datos.' }, { status: 400 });
  }
  const v = validarGiro(body);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });

  const db = createAdminClient();
  // `*`: sin db/065 no hay ruleta_enabled y el negocio cuenta como "sin ruleta".
  const { data: tenant } = await db.from('tenants').select('*').eq('slug', body.slug).maybeSingle();
  if (!tenant || tenant.ruleta_enabled !== true || !acceptsNewBookings(tenant)) {
    return NextResponse.json({ error: NO_HAY }, { status: 404 });
  }
  const { config } = await cargarConfig(db, tenant.id);
  if (!config.activa || !config.premios.some((p) => !p.sinPremio)) {
    return NextResponse.json({ error: NO_HAY }, { status: 404 });
  }

  // shortcut: dos giros simultáneos del mismo teléfono podrían pasar los
  // dos (lectura y escritura separadas). Igual el teléfono no se verifica;
  // si se abusa, pasar a una función SQL con advisory lock.
  const { data: ultimo } = await db
    .from('ruleta_giros')
    .select('created_at')
    .eq('tenant_id', tenant.id)
    .eq('telefono', v.telefono)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const proximo = proximoGiro(ultimo?.created_at, config.diasEntreGiros);
  if (proximo) {
    return NextResponse.json(
      { error: `Ya giraste la ruleta. Puedes volver a girar a partir del ${longDate(proximo, tenant.timezone)}.` },
      { status: 409 }
    );
  }

  const premio = elegirPremio(config.premios, randomInt(pesoTotal(config.premios)));
  // Un contacto de más no rompe nada: si falla, el giro sigue.
  const contactId = await resolveContact(db, tenant.id, { name: v.nombre, phone: v.telefono });
  const vence = premio.sinPremio ? null : venceEl(config.vigenciaDias);

  let codigo: string | null = null;
  let error: { code?: string; message: string } | null = null;
  for (let intento = 0; intento < 3; intento++) {
    codigo = premio.sinPremio ? null : nuevoCodigo(randomInt);
    ({ error } = await db.from('ruleta_giros').insert({
      tenant_id: tenant.id,
      contact_id: contactId,
      nombre: v.nombre,
      telefono: v.telefono,
      premio: premio.texto,
      sin_premio: premio.sinPremio,
      codigo,
      vence_at: vence?.toISOString() ?? null,
    }));
    // 23505 = el código ya existía en este negocio: otro intento.
    if (error?.code !== '23505') break;
  }
  if (error) {
    console.error('ruleta giro failed', error.code, error.message);
    return NextResponse.json({ error: 'No se pudo girar. Inténtalo otra vez en un momento.' }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    premioId: premio.id,
    premio: premio.texto,
    sinPremio: premio.sinPremio,
    codigo,
    vence: vence ? longDate(vence, tenant.timezone) : null,
    dias: config.diasEntreGiros,
  });
}
