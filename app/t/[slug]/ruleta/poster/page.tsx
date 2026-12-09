import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { productosDe } from '@/lib/products';
import { tenantShareUrl } from '@/lib/urls';
import { cargarConfig } from '@/lib/ruleta/datos';
import { tenantColorCssVars, PLATFORM_PRIMARY, PLATFORM_SECONDARY, PLATFORM_ACCENT } from '@/lib/branding/colors';
import { BusinessMark } from '@/components/tenant-dash/BusinessMark';
import { QrSvg } from '@/components/ruleta/QrSvg';
import { Imprimir } from '@/components/ruleta/Imprimir';

// El póster del mostrador (db/065), tamaño carta. Fuera del panel a
// propósito: así se imprime sin el menú. Es público pero no tiene nada
// que no esté ya en el QR (el nombre del negocio y el link a /ruleta).

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Póster de la ruleta', robots: { index: false } };

export default async function PosterRuletaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: tenant } = await (await createClient())
    .from('tenants')
    .select('id, name, logo_url, primary_color, secondary_color, accent_color')
    .eq('slug', slug)
    .maybeSingle();
  if (!tenant || !(await productosDe(slug)).ruleta) notFound();
  const { config } = await cargarConfig(createAdminClient(), tenant.id);

  const primary = tenant.primary_color ?? PLATFORM_PRIMARY;
  const url = `${tenantShareUrl(slug)}/ruleta`;

  return (
    <main
      className="force-light flex min-h-screen flex-col items-center bg-paper px-4 py-8 text-ink print:block print:bg-surface print:p-0"
      style={{ ...tenantColorCssVars(primary, tenant.secondary_color ?? PLATFORM_SECONDARY, tenant.accent_color ?? PLATFORM_ACCENT), printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' } as React.CSSProperties}
    >
      <div className="mb-5 flex w-full max-w-[8.5in] items-center justify-between gap-3 print:hidden">
        <p className="text-sm text-muted">Tamaño carta. Pégalo junto a la caja.</p>
        <Imprimir />
      </div>

      <article className="flex aspect-[8.5/11] w-full max-w-[8.5in] flex-col items-center overflow-hidden rounded-3xl bg-surface text-center shadow-xl ring-1 ring-border print:h-[10.5in] print:max-w-none print:rounded-none print:shadow-none print:ring-0">
        <div className="flex w-full flex-col items-center gap-3 bg-primary px-8 pb-10 pt-10 text-[rgb(var(--color-cta-fg))]">
          <BusinessMark name={tenant.name} logoUrl={tenant.logo_url} color={primary} size="lg" />
          <p className="text-xl font-semibold">{tenant.name}</p>
          <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">Gira y gana</h1>
          <p className="text-lg opacity-90">Un premio te espera en la ruleta</p>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 py-8">
          <QrSvg value={url} label={`Código QR a ${url}`} className="h-[min(55vw,3.6in)] w-[min(55vw,3.6in)] print:h-[3.8in] print:w-[3.8in]" />
          <div>
            <p className="text-2xl font-semibold text-ink">Escanea con la cámara de tu celular</p>
            <p className="mt-2 text-base text-muted">Deja tu nombre y WhatsApp, gira y enseña tu código en caja.</p>
          </div>
        </div>
        <p className="w-full border-t border-border px-8 py-4 text-sm text-muted">
          {url.replace(/^https?:\/\//, '')} · Un giro por persona cada {config.diasEntreGiros} días
        </p>
      </article>
    </main>
  );
}
