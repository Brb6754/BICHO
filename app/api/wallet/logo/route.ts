import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { SITE_URL } from '@/lib/seo/sitio';
import { descargar, esNuestro } from '@/lib/imagenes/logoPropio';

// El logo del negocio listo para Google Wallet: PNG cuadrado, sin
// transparencia (Google la pinta de negro) y con aire para su recorte
// circular. Se pide por slug y la URL del logo sale de la base: nunca se
// acepta una URL en los parámetros (SSRF).

export const dynamic = 'force-dynamic';

const LADO = 660; // mínimo que pide Google
const CAJA = Math.round(LADO * 0.7); // 15% de margen por lado: cabe completo en el círculo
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
