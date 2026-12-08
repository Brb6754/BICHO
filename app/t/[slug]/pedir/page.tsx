import { tenantShareUrl } from '@/lib/urls';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { productosDe } from '@/lib/products';
import { dayKey } from '@/lib/dates/tenantTime';
import { PublicShell } from '@/components/tenant-public/PublicShell';
import { BookingPausedNotice, bookingPause } from '@/components/tenant-public/BookingPausedNotice';
import { HeroSection } from '@/components/blocks/Sections';
import { PedidoFlow, type ProductoPublico } from '@/components/pedidos/PedidoFlow';
import { isFontKey, type FontKey } from '@/lib/branding/fonts';
import {
  tenantDarkBase,
  PLATFORM_PRIMARY,
  PLATFORM_SECONDARY,
  PLATFORM_ACCENT,
  tenantDarkModeCssVars,
  mixToPaper,
} from '@/lib/branding/colors';
import { normalizeDesign, type TemplateDesign } from '@/lib/templates/blocks';

// La página donde un cliente arma su pedido (db/064). Hermana de
// /reservar y /reuniones: misma piel literal (PublicShell + banda de
// identidad), distinto contenido. Sin cobro en línea.

function resolveFontKey(value: unknown): FontKey {
  return typeof value === 'string' && isFontKey(value) ? value : 'inter';
}

const PAPEL_POR_DEFECTO = '#F7F6F3';

function paperFor(guardado: string | null | undefined, primary: string, accent: string): string {
  if (!guardado || guardado.toUpperCase() === PAPEL_POR_DEFECTO) return mixToPaper(primary, accent);
  return guardado;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: tenant } = await supabase.from('tenants').select('name').eq('slug', slug).maybeSingle();
  if (!tenant?.name) return { title: 'Haz tu pedido' };
  return {
    title: `${tenant.name} · Haz tu pedido`,
    description: `Elige tus productos y haz tu pedido a ${tenant.name}.`,
    alternates: { canonical: `${tenantShareUrl(slug)}/pedir` },
  };
}

export async function generateViewport({ params }: { params: Promise<{ slug: string }> }): Promise<Viewport> {
  const { slug } = await params;
  const supabase = await createClient();
  const [{ data: colors }, { data: mode }] = await Promise.all([
    supabase.from('tenants').select('primary_color, secondary_color, accent_color, background_color').eq('slug', slug).maybeSingle(),
    supabase.from('tenants').select('theme_mode').eq('slug', slug).maybeSingle(),
  ]);
  if (mode?.theme_mode === 'dark') {
    const paper = tenantDarkModeCssVars(
      colors?.primary_color ?? PLATFORM_PRIMARY,
      colors?.secondary_color ?? PLATFORM_SECONDARY,
      colors?.accent_color ?? PLATFORM_ACCENT
    )['--tenant-dark-paper'];
    return { themeColor: `rgb(${paper.split(' ').join(', ')})`, colorScheme: 'dark' };
  }
  return { themeColor: colors?.background_color ?? PAPEL_POR_DEFECTO, colorScheme: 'light' };
}

export default async function PedirPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();

  const { data: tenant } = await supabase.from('tenants').select('id, name, timezone').eq('slug', slug).maybeSingle();
  if (!tenant) notFound();
  // Sin el módulo (o sin db/064) no hay tienda: 404, igual que /reservar sin citas.
  const productos = await productosDe(slug);
  if (!productos.pedidos) notFound();

  const pausa = await bookingPause(slug);
  if (pausa) return <BookingPausedNotice {...pausa} />;

  const [{ data: branding_raw }, { data: mode }, { data: paginaRow }, { data: ajustes }] = await Promise.all([
    supabase
      .from('tenants')
      .select('primary_color, secondary_color, accent_color, background_color, text_color, logo_url, font_heading, font_body, description')
      .eq('slug', slug)
      .maybeSingle(),
    supabase.from('tenants').select('theme_mode').eq('slug', slug).maybeSingle(),
    supabase.from('tenants').select('page_design').eq('slug', slug).maybeSingle(),
    supabase.from('tenants').select('pedidos_domicilio').eq('slug', slug).maybeSingle(),
  ]);

  // El catálogo se lee en el servidor con service_role y columnas
  // explícitas: las tablas no tienen lectura pública (db/064).
  const db = createAdminClient();
  const [{ data: prodRows }, { data: varRows }] = await Promise.all([
    db
      .from('pedido_productos')
      .select('id, nombre, descripcion, foto_url')
      .eq('tenant_id', tenant.id)
      .eq('visible', true)
      .order('nombre'),
    db
      .from('pedido_variantes')
      .select('id, producto_id, nombre, precio_cents, stock, orden')
      .eq('tenant_id', tenant.id)
      .order('orden'),
  ]);
  const catalogo: ProductoPublico[] = (prodRows ?? [])
    .map((p) => ({
      id: p.id as string,
      nombre: p.nombre as string,
      descripcion: (p.descripcion as string) ?? '',
      fotoUrl: (p.foto_url as string | null) ?? null,
      variantes: (varRows ?? [])
        .filter((v) => v.producto_id === p.id)
        .map((v) => ({ id: v.id as string, nombre: v.nombre as string, precioCents: v.precio_cents as number, stock: v.stock as number | null })),
    }))
    .filter((p) => p.variantes.length > 0);

  const isDark = mode?.theme_mode === 'dark';
  const primaryColor = branding_raw?.primary_color ?? PLATFORM_PRIMARY;
  const secondaryColor = branding_raw?.secondary_color ?? PLATFORM_SECONDARY;
  const accentColor = branding_raw?.accent_color ?? PLATFORM_ACCENT;
  const design = normalizeDesign((paginaRow?.page_design as Partial<TemplateDesign> | null) ?? null);
  const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? 'localhost:3000';
  const privacidadUrl = `${rootDomain.startsWith('localhost') ? 'http' : 'https'}://${rootDomain}/privacidad`;

  return (
    <PublicShell
      headingKey={resolveFontKey(branding_raw?.font_heading)}
      bodyKey={resolveFontKey(branding_raw?.font_body)}
      design={design}
      isDark={isDark}
      primaryColor={primaryColor}
      secondaryColor={secondaryColor}
      accentColor={accentColor}
      backgroundColor={paperFor(branding_raw?.background_color, primaryColor, accentColor)}
      textColor={branding_raw?.text_color ?? '#1A1A1A'}
    >
      <HeroSection
        variant="header"
        props={{
          title: tenant.name,
          subtitle: branding_raw?.description || 'Elige tus productos y haz tu pedido.',
          eyebrow: '',
          backgroundImageUrl: '',
          align: 'left',
          ctaText: '',
          ctaLink: '',
        }}
        branding={{
          primaryColor,
          accentColor,
          logoUrl: branding_raw?.logo_url ?? null,
          isDark,
          darkBase: isDark ? tenantDarkBase(primaryColor, secondaryColor, accentColor) : undefined,
        }}
        tucked
      />
      <div className="relative mx-auto -mt-7 w-full max-w-2xl px-3 pb-10 sm:-mt-16 sm:px-6 sm:pb-14">
        {catalogo.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-surface px-6 py-10 text-center">
            <p className="text-[15px] font-medium text-ink">Todavía no hay productos para pedir</p>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">Vuelve pronto o escríbenos para hacer tu pedido.</p>
          </div>
        ) : (
          <PedidoFlow
            slug={slug}
            businessName={tenant.name}
            productos={catalogo}
            domicilio={ajustes?.pedidos_domicilio === true}
            hoy={dayKey(new Date(), tenant.timezone)}
            privacidadUrl={privacidadUrl}
            whatsappLive={Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID)}
          />
        )}
      </div>
    </PublicShell>
  );
}
