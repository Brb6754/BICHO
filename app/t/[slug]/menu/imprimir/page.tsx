import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { createAdminClient } from '@/lib/supabase/admin';
import { tenantShareUrl } from '@/lib/urls';
import { menuActivo } from '@/lib/menu/logica';
import { FONT_OPTIONS, googleFontsHref, isFontKey, type FontKey } from '@/lib/branding/fonts';
import { PLATFORM_ACCENT, PLATFORM_PRIMARY, contrastRatio, legibleBrandText, tenantCtaStyle } from '@/lib/branding/colors';
import { Qr } from '@/components/menu/Qr';
import { BotonImprimir } from '@/components/menu/BotonImprimir';

// Pósters y tarjetas con QR para imprimir (db/066): un póster general y
// una tarjeta por mesa (/menu?mesa=N), cuatro por hoja carta.
//
// Vive FUERA de /dashboard a propósito: así no hereda el menú lateral ni
// el banner del panel, y lo que sale en la hoja es solo lo imprimible.
// Igual exige sesión de alguien del negocio.

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Imprimir QR del menú', robots: { index: false, follow: false } };

const POR_HOJA = 4;

function fontKey(value: unknown, fallback: FontKey): FontKey {
  return typeof value === 'string' && isFontKey(value) ? value : fallback;
}

export default async function ImprimirMenuPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let tenantId: string;
  try {
    ({ tenantId } = await requireTenantStaff(slug));
  } catch {
    redirect('/login');
  }

  const { data } = await createAdminClient().from('tenants').select('*').eq('id', tenantId).maybeSingle();
  const t = (data ?? {}) as Record<string, unknown>;
  const nombre = (t.name as string) ?? '';
  const logo = (t.logo_url as string | null) || null;
  const primary = (t.primary_color as string | null) ?? PLATFORM_PRIMARY;
  const accent = (t.accent_color as string | null) ?? PLATFORM_ACCENT;
  const heading = fontKey(t.font_heading, 'inter');
  const body = fontKey(t.font_body, 'inter');
  const mesas = typeof t.menu_mesas === 'number' ? t.menu_mesas : 0;

  // Sobre papel blanco: la marca solo si se lee; el QR, en el color del negocio solo si contrasta de sobra.
  const marca = legibleBrandText(primary, accent, '#FFFFFF');
  const tinta = contrastRatio(primary, '#FFFFFF') >= 7 ? primary : '#111111';
  const url = `${tenantShareUrl(slug)}/menu`;
  const urlCorta = url.replace(/^https?:\/\//, '');
  const headingFont: React.CSSProperties = { fontFamily: FONT_OPTIONS[heading].family };
  const hojas: number[][] = [];
  for (let i = 1; i <= mesas; i += POR_HOJA) hojas.push(Array.from({ length: Math.min(POR_HOJA, mesas - i + 1) }, (_, k) => i + k));

  const marcaDe = (grande: boolean) =>
    logo ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logo} alt={nombre} className={`${grande ? 'h-24' : 'h-12'} w-auto max-w-[70%] object-contain`} />
    ) : (
      <p className={`${grande ? 'text-5xl' : 'text-2xl'} font-semibold leading-tight text-[#111]`} style={headingFont}>
        {nombre}
      </p>
    );

  return (
    <div className="force-light min-h-screen bg-[#ECEAE6] pb-16 text-[#111] print:bg-white print:pb-0" style={{ fontFamily: FONT_OPTIONS[body].family }}>
      <link rel="stylesheet" href={googleFontsHref([heading, body])} />
      <style>{`@page { size: letter; margin: 10mm; } @media print { html, body { background: #fff !important; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>

      <div className="sticky top-0 z-10 border-b border-black/10 bg-white/90 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-[216mm] flex-wrap items-center justify-between gap-3 px-4 py-3">
          {/* Ruta pública: el proxy la reescribe a /t/{slug}/dashboard/menu. */}
          <a href="/dashboard/menu" className="inline-flex min-h-11 items-center gap-2 text-[15px] font-medium text-[#111]">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Volver
          </a>
          <p className="text-sm text-black/60">
            {1 + hojas.length} {hojas.length === 0 ? 'hoja' : 'hojas'} carta · {mesas} {mesas === 1 ? 'mesa' : 'mesas'}
          </p>
          <BotonImprimir style={tenantCtaStyle(primary, accent)} />
        </div>
        {!menuActivo(t) && (
          <p className="mx-auto max-w-[216mm] px-4 pb-3 text-sm text-[#9A3412]">
            Tu menú está apagado: si imprimes ahora, el QR abrirá una página que no existe. Préndelo en Menú con QR antes de repartirlos.
          </p>
        )}
        {mesas === 0 && (
          <p className="mx-auto max-w-[216mm] px-4 pb-3 text-sm text-black/60">Escribe cuántas mesas tienes en Menú con QR y aquí sale una tarjeta para cada una.</p>
        )}
      </div>

      {/* Póster general: para la entrada, la caja o la pared. */}
      <section className="mx-auto mt-6 flex h-[259mm] w-[196mm] break-after-page flex-col items-center justify-between bg-white px-[16mm] py-[18mm] text-center shadow-sm print:mt-0 print:shadow-none">
        {marcaDe(true)}
        <div className="flex flex-col items-center">
          <p className="text-sm font-semibold uppercase tracking-[0.2em]" style={{ color: marca }}>
            Nuestro menú
          </p>
          <p className="mt-2 text-4xl font-semibold leading-tight" style={headingFont}>
            Escanea y mira lo que hay
          </p>
          <Qr texto={url} color={tinta} className="mt-8 h-[110mm] w-[110mm]" />
        </div>
        <div>
          <p className="text-base text-black/70">Abre la cámara de tu celular y apunta al código.</p>
          <p className="mt-1 text-sm text-black/50">{urlCorta}</p>
        </div>
      </section>

      {/* Tarjetas por mesa: 2 × 2 por hoja, con línea punteada para recortar. */}
      {hojas.map((hoja, h) => (
        <section
          key={h}
          className={`mx-auto mt-6 grid h-[259mm] w-[196mm] grid-cols-2 grid-rows-2 gap-[4mm] bg-white p-0 shadow-sm print:mt-0 print:shadow-none ${h < hojas.length - 1 ? 'break-after-page' : ''}`}
        >
          {hoja.map((n) => (
            <div key={n} className="flex flex-col items-center justify-between border border-dashed border-black/25 px-[6mm] py-[7mm] text-center">
              {marcaDe(false)}
              <div className="flex flex-col items-center">
                <p className="text-4xl font-semibold leading-none" style={{ ...headingFont, color: marca }}>
                  Mesa {n}
                </p>
                <Qr texto={`${url}?mesa=${n}`} color={tinta} className="mt-4 h-[58mm] w-[58mm]" />
              </div>
              <p className="text-[13px] leading-snug text-black/70">Escanea para ver el menú</p>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
