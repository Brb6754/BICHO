import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { productosDe } from '@/lib/products';
import { bookingPause } from '@/components/tenant-public/BookingPausedNotice';
import { PublicShell } from '@/components/tenant-public/PublicShell';
import { HeroSection } from '@/components/blocks/Sections';
import { RuletaFlow } from '@/components/ruleta/RuletaFlow';
import { cargarConfig } from '@/lib/ruleta/datos';
import { isFontKey, type FontKey } from '@/lib/branding/fonts';
import { tenantDarkBase, PLATFORM_PRIMARY, PLATFORM_SECONDARY, PLATFORM_ACCENT, mixToPaper } from '@/lib/branding/colors';
import { normalizeDesign, type TemplateDesign } from '@/lib/templates/blocks';

// La ruleta del mostrador (db/065): el QR del póster trae aquí. Misma
// piel que /reservar y /pedir (PublicShell + banda de identidad). La
// config se lee con service_role: las tablas no tienen lectura pública.

export const dynamic = 'force-dynamic';

const fontKey = (v: unknown): FontKey => (typeof v === 'string' && isFontKey(v) ? v : 'inter');

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { data: tenant } = await (await createClient()).from('tenants').select('name').eq('slug', slug).maybeSingle();
  return { title: tenant?.name ? `${tenant.name} · Gira y gana` : 'Gira y gana', robots: { index: false } };
}

export default async function RuletaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: tenant } = await supabase
    .from('tenants')
    .select('id, name, primary_color, secondary_color, accent_color, background_color, text_color, logo_url, font_heading, font_body, description')
    .eq('slug', slug)
    .maybeSingle();
  if (!tenant) notFound();
  // Sin db/065 no hay ruleta_enabled: 404, igual que /pedir sin pedidos.
  if (!(await productosDe(slug)).ruleta || (await bookingPause(slug))) notFound();

  const [{ falta, config }, { data: mode }, { data: paginaRow }] = await Promise.all([
    cargarConfig(createAdminClient(), tenant.id),
    supabase.from('tenants').select('theme_mode').eq('slug', slug).maybeSingle(),
    supabase.from('tenants').select('page_design').eq('slug', slug).maybeSingle(),
  ]);
  if (falta) notFound();

  const isDark = mode?.theme_mode === 'dark';
  const primaryColor = tenant.primary_color ?? PLATFORM_PRIMARY;
  const secondaryColor = tenant.secondary_color ?? PLATFORM_SECONDARY;
  const accentColor = tenant.accent_color ?? PLATFORM_ACCENT;
  const papel = !tenant.background_color || tenant.background_color.toUpperCase() === '#F7F6F3' ? mixToPaper(primaryColor, accentColor) : tenant.background_color;
  const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? 'localhost:3000';
  const privacidadUrl = `${rootDomain.startsWith('localhost') ? 'http' : 'https'}://${rootDomain}/privacidad`;
  const lista = config.activa && config.premios.some((p) => !p.sinPremio);

  return (
    <PublicShell
      headingKey={fontKey(tenant.font_heading)}
      bodyKey={fontKey(tenant.font_body)}
      design={normalizeDesign((paginaRow?.page_design as Partial<TemplateDesign> | null) ?? null)}
      isDark={isDark}
      primaryColor={primaryColor}
      secondaryColor={secondaryColor}
      accentColor={accentColor}
      backgroundColor={papel}
      textColor={tenant.text_color ?? '#1A1A1A'}
    >
      <HeroSection
        variant="header"
        props={{
          title: tenant.name,
          subtitle: tenant.description || 'Gira la ruleta y llévate un premio.',
          eyebrow: '',
          backgroundImageUrl: '',
          align: 'left',
          ctaText: '',
          ctaLink: '',
        }}
        branding={{
          primaryColor,
          accentColor,
          logoUrl: tenant.logo_url ?? null,
          isDark,
          darkBase: isDark ? tenantDarkBase(primaryColor, secondaryColor, accentColor) : undefined,
        }}
        tucked
      />
      <div className="relative mx-auto -mt-7 w-full max-w-xl px-3 pb-10 sm:-mt-16 sm:px-6 sm:pb-14">
        {lista ? (
          <RuletaFlow
            slug={slug}
            // Sin pesos: la probabilidad la conoce solo el servidor.
            opciones={config.premios.map(({ id, texto, sinPremio }) => ({ id, texto, sinPremio }))}
            privacidadUrl={privacidadUrl}
          />
        ) : (
          <div className="rounded-3xl border border-dashed border-border bg-surface px-6 py-10 text-center">
            <p className="text-[15px] font-medium text-ink">Hoy no hay ruleta</p>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">Pregunta en el mostrador cuándo vuelve.</p>
          </div>
        )}
      </div>
    </PublicShell>
  );
}
