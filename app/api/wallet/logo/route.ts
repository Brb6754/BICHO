import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { SITE_URL } from '@/lib/seo/sitio';

// El logo del negocio listo para Google Wallet: PNG cuadrado, sin
// transparencia (Google la pinta de negro) y con aire para su recorte
// circular. Se pide por slug y la URL del logo sale de la base: nunca se
// acepta una URL en los parámetros (SSRF).

export const dynamic = 'force-dynamic';

const LADO = 660; // mínimo que pide Google
const CAJA = Math.round(LADO * 0.7); // 15% de margen por lado: cabe completo en el círculo
const MAX_BYTES = 5 * 1024 * 1024;

/** Solo archivos de nuestro sitio o del Storage público propio. */
function esNuestro(url: URL): boolean {
  if (url.origin === SITE_URL) return true;
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!supabase && url.protocol === 'https:' && url.origin === new URL(supabase).origin && url.pathname.startsWith('/storage/v1/object/public/');
}

async function descargar(url: URL): Promise<Buffer> {
  // redirect: 'error' para que nadie salte a otro host después del filtro.
  const r = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!r.ok || !r.body) throw new Error(`logo ${r.status}`);
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const parte of r.body as unknown as AsyncIterable<Uint8Array>) {
    total += parte.length;
    if (total > MAX_BYTES) throw new Error('logo demasiado grande');
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

async function componer(original: Buffer): Promise<Buffer> {
  // require aquí y no import arriba: si el binario de sharp no carga (Windows
  // local), cae al catch y se redirige al original. Con import(), Turbopack
  // deja además un rechazo suelto que tumba el proceso entero.
  const sharp = require('sharp') as typeof import('sharp').default;
  const logo = await sharp(original, { limitInputPixels: 40_000_000 }).trim().png().toBuffer();

  // Un logo claro con transparencia (letras blancas, como el de bicho)
  // desaparecería sobre blanco: ese va sobre oscuro. Se mide qué tan
  // oscuros son, en promedio, los pixeles que sí se ven.
  const { isOpaque, channels } = await sharp(logo).stats();
  let background = '#FFFFFF';
  if (!isOpaque) {
    const gris = await sharp(await sharp(logo).flatten({ background }).png().toBuffer()).greyscale().stats();
    const visible = channels[channels.length - 1].mean;
    if ((255 - gris.channels[0].mean) / visible < 0.25) background = '#1A1A1A';
  }

  const margen = (LADO - CAJA) / 2;
  return sharp(logo)
    .flatten({ background })
    .resize(CAJA, CAJA, { fit: 'contain', background })
    .extend({ top: margen, bottom: margen, left: margen, right: margen, background })
    .png()
    .toBuffer();
}

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get('n') ?? '';
  if (!/^[a-z0-9-]{1,63}$/.test(slug)) return new Response('Negocio inválido', { status: 400 });

  const { data: tenant, error } = await createAdminClient().from('tenants').select('logo_url').eq('slug', slug).maybeSingle();
  if (error) return new Response('No se pudo leer el negocio', { status: 500 });
  if (!tenant) return new Response('Negocio no encontrado', { status: 404 });

  let url = new URL('/logo.png', SITE_URL);
  try {
    if (tenant.logo_url) url = new URL(tenant.logo_url, SITE_URL);
    if (!esNuestro(url)) throw new Error(`host no permitido: ${url.host}`);
    const png = await componer(await descargar(url));
    return new Response(new Uint8Array(png), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  } catch (e) {
    console.error('wallet: logo sin procesar', slug, e);
    // Temporal y sin caché: en cuanto se arregle, la misma URL da el PNG.
    return NextResponse.redirect(url, { status: 307, headers: { 'Cache-Control': 'no-store' } });
  }
}
