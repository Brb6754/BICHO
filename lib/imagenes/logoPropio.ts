import { SITE_URL } from '@/lib/seo/sitio';

// Bajar el logo de un negocio para procesarlo en el servidor (pase de
// Wallet, imagen de posts). La URL sale de la base, nunca de la petición,
// y aun así solo se aceptan hosts propios (SSRF).

const MAX_BYTES = 5 * 1024 * 1024;

/** Solo archivos de nuestro sitio o del Storage público propio. */
export function esNuestro(url: URL): boolean {
  if (url.origin === SITE_URL) return true;
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!supabase && url.protocol === 'https:' && url.origin === new URL(supabase).origin && url.pathname.startsWith('/storage/v1/object/public/');
}

export async function descargar(url: URL): Promise<Buffer> {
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
