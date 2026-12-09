import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShoppingBag } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { tenantShareUrl } from '@/lib/urls';
import { acceptsNewBookings } from '@/lib/billing/trial';
import { formatoPesos } from '@/lib/caja/resumen';
import { cargarCatalogo, type PlatilloPublico } from '@/lib/menu/datos';
import { agruparPorCategoria, menuActivo, parseMesa } from '@/lib/menu/logica';
import { PublicShell } from '@/components/tenant-public/PublicShell';
import { MenuNav } from '@/components/menu/MenuNav';
import { isFontKey, type FontKey } from '@/lib/branding/fonts';
import {
  PLATFORM_PRIMARY,
  PLATFORM_SECONDARY,
  PLATFORM_ACCENT,
  legibleBrandText,
  mixToPaper,
  tenantCtaStyle,
  tenantDarkBase,
  withAlpha,
} from '@/lib/branding/colors';
import { normalizeDesign, type TemplateDesign } from '@/lib/templates/blocks';
import { generateViewport as viewportPedir } from '../pedir/page';

// MENÚ DIGITAL CON QR (db/066). La carta que abre el QR de la mesa:
// {slug}.bichomx.com/menu?mesa=5. Solo lectura. Sale del catálogo de
// Pedidos (lib/menu/datos.ts) — no hay catálogo paralelo — y se viste
// con la misma piel que /pedir y /reservar (PublicShell).

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ mesa?: string | string[] }> };

const PAPEL_POR_DEFECTO = '#F7F6F3';
const headingStyle: React.CSSProperties = {
  fontFamily: 'var(--tpl-heading-font, var(--font-heading))',
  letterSpacing: 'var(--tpl-heading-tracking)',
  textTransform: 'var(--tpl-heading-transform)' as React.CSSProperties['textTransform'],
};

function fontKey(value: unknown): FontKey {
  return typeof value === 'string' && isFontKey(value) ? value : 'inter';
}

async function tenantDe(slug: string) {
  const supabase = await createClient();
  // `*`: tolera migraciones pendientes (sin db/066 no hay menu_enabled → 404).
  const { data } = await supabase.from('tenants').select('*').eq('slug', slug).maybeSingle();
  return data as Record<string, unknown> | null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = await tenantDe(slug);
  if (!t?.name) return { title: 'Menú' };
  return {
    title: `${t.name} · Menú`,
    description: `El menú de ${t.name}.`,
    alternates: { canonical: `${tenantShareUrl(slug)}/menu` },
  };
}

// Mismo color de barra del navegador que /pedir (papel del negocio o su oscuro).
export const generateViewport = viewportPedir;

export default async function MenuPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const t = await tenantDe(slug);
  if (!t || !menuActivo(t) || !acceptsNewBookings(t)) notFound();

  const mesa = parseMesa((await searchParams).mesa);
  const secciones = agruparPorCategoria(await cargarCatalogo(t.id as string));
  const conNombre = secciones.some((s) => s.categoria !== '');

  const isDark = t.theme_mode === 'dark';
  const primary = (t.primary_color as string | null) ?? PLATFORM_PRIMARY;
  const secondary = (t.secondary_color as string | null) ?? PLATFORM_SECONDARY;
  const accent = (t.accent_color as string | null) ?? PLATFORM_ACCENT;
  const guardado = t.background_color as string | null;
  const paper = !guardado || guardado.toUpperCase() === PAPEL_POR_DEFECTO ? mixToPaper(primary, accent) : guardado;
  const ground = isDark ? tenantDarkBase(primary, secondary, accent) : paper;
  const marca = legibleBrandText(primary, accent, ground);
  const cta = tenantCtaStyle(primary, accent);
  const nombre = t.name as string;
  const logo = (t.logo_url as string | null) || null;
  const descripcion = (t.description as string | null) || '';

  return (
    <PublicShell
      headingKey={fontKey(t.font_heading)}
      bodyKey={fontKey(t.font_body)}
      design={normalizeDesign((t.page_design as Partial<TemplateDesign> | null) ?? null)}
      isDark={isDark}
      primaryColor={primary}
      secondaryColor={secondary}
      accentColor={accent}
      backgroundColor={paper}
      textColor={(t.text_color as string | null) ?? '#1A1A1A'}
    >
      <header className="mx-auto w-full max-w-2xl px-5 pb-6 pt-8 sm:px-6 sm:pt-12">
        <div className="flex items-center gap-3.5">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="h-14 w-14 shrink-0 rounded-2xl bg-surface object-contain ring-1 ring-border" />
          ) : (
            <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-2xl font-semibold" style={{ ...cta, ...headingStyle, boxShadow: 'none' }}>
              {nombre.trim().charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: marca }}>
              Menú{mesa ? <span className="text-muted"> · Mesa {mesa}</span> : null}
            </p>
            <h1 className="mt-0.5 text-[1.75rem] font-semibold leading-tight text-ink sm:text-4xl" style={headingStyle}>
              {nombre}
            </h1>
          </div>
        </div>
        {descripcion && <p className="mt-4 max-w-prose text-[15px] leading-relaxed text-muted">{descripcion}</p>}
      </header>

      {conNombre && secciones.length > 1 && (
        <MenuNav
          secciones={secciones.map((s, i) => ({ id: `sec-${i}`, nombre: s.categoria || 'Más' }))}
          activoStyle={{ background: cta.background, color: cta.color }}
          fondo={isDark ? undefined : withAlpha(paper, 0.88)}
        />
      )}

      <div className="mx-auto w-full max-w-2xl px-5 pb-16 sm:px-6">
        {secciones.length === 0 ? (
          <div className="mt-4 rounded-3xl border border-dashed border-border bg-surface px-6 py-10 text-center">
            <p className="text-[15px] font-medium text-ink">Estamos preparando nuestro menú</p>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">Pregunta en el mostrador qué hay hoy.</p>
          </div>
        ) : (
          secciones.map((s, i) => (
            <section key={s.categoria || '_'} id={`sec-${i}`} aria-labelledby={conNombre ? `sec-${i}-t` : undefined} className="scroll-mt-16 pt-8">
              {conNombre && (
                <div className="mb-1 flex items-baseline gap-3">
                  <h2 id={`sec-${i}-t`} className="text-xl font-semibold text-ink sm:text-2xl" style={headingStyle}>
                    {s.categoria || 'Más'}
                  </h2>
                  <span aria-hidden="true" className="h-[3px] w-8 shrink-0 translate-y-[-0.3em] rounded-full" style={{ backgroundColor: accent }} />
                </div>
              )}
              <ul className="divide-y divide-border">
                {s.productos.map((p) => (
                  <Platillo key={p.id} p={p} marca={marca} />
                ))}
              </ul>
            </section>
          ))
        )}

        <div className="mt-12 rounded-3xl bg-surface p-5 ring-1 ring-border sm:p-6">
          <p className="text-[15px] font-semibold text-ink">¿Se te antojó para llevar?</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">Haz tu pedido en línea y pasa por él.</p>
          {/* Relativo a propósito: /menu → /pedir sirve igual en {slug}.bichomx.com y en /t/{slug}. menuActivo ya exige Pedidos prendido. */}
          <a
            href="pedir"
            className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full px-6 text-[15px] font-semibold transition-[transform,filter] duration-150 hover:brightness-105 active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
            style={cta}
          >
            <ShoppingBag className="h-[18px] w-[18px]" aria-hidden="true" />
            Pedir para llevar
          </a>
        </div>
      </div>
    </PublicShell>
  );
}

/** Un renglón de la carta: nombre ··· precio, como en papel. Con foto, la foto a la derecha. */
function Platillo({ p, marca }: { p: PlatilloPublico; marca: string }) {
  const agotado = p.agotado || p.variantes.every((v) => v.stock === 0);
  const precios = p.variantes.map((v) => v.precioCents);
  const unPrecio = precios.every((x) => x === precios[0]);
  const opciones = p.variantes.filter((v) => v.nombre);

  return (
    <li className={`flex gap-4 py-4 ${agotado ? 'opacity-55' : ''}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="text-[16px] font-semibold leading-snug text-ink">{p.nombre}</h3>
          <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-0.25em] border-b border-dotted border-ink/25" />
          {agotado ? (
            <span className="shrink-0 rounded-full bg-ink/[0.07] px-2.5 py-0.5 text-[12px] font-semibold text-muted">Agotado</span>
          ) : unPrecio ? (
            <span className="shrink-0 text-[16px] font-semibold tabular-nums" style={{ color: marca }}>
              {formatoPesos(precios[0])}
            </span>
          ) : null}
        </div>
        {p.descripcion && <p className="mt-1 text-[14px] leading-relaxed text-muted">{p.descripcion}</p>}
        {opciones.length > 0 &&
          (unPrecio ? (
            <p className="mt-1.5 text-[13px] text-muted">{opciones.map((v) => v.nombre).join(' · ')}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {p.variantes.map((v) => (
                <li key={v.id} className={`flex items-baseline gap-2 text-[14px] ${v.stock === 0 ? 'text-muted line-through' : 'text-ink'}`}>
                  <span>{v.nombre || p.nombre}</span>
                  <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-0.25em] border-b border-dotted border-ink/15" />
                  <span className="tabular-nums">{formatoPesos(v.precioCents)}</span>
                </li>
              ))}
            </ul>
          ))}
      </div>
      {p.fotoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.fotoUrl} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-2xl object-cover sm:h-24 sm:w-24" style={{ borderRadius: 'var(--tpl-image-radius, 16px)' }} />
      )}
    </li>
  );
}
