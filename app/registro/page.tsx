import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { MarketingNav } from '@/components/marketing/MarketingNav';
import { GridField } from '@/components/marketing/Flourishes';
import { RegistroFlow } from './RegistroFlow';
import { Medicion } from '@/components/marketing/seo/Medicion';
import { PillLink } from '@/components/marketing/Primitives';
import { planDe } from '@/lib/billing/planes';
import { MENSAJE_ALTA, metaPagina, registroAbierto, textoAlta, urlAlta } from '@/lib/seo/sitio';

const META = metaPagina({
  titulo: 'Crea tu página de reservas gratis · bicho',
  descripcion: 'Crea la página de citas de tu negocio en 10 minutos, desde tu celular. 15 días gratis, sin tarjeta.',
  path: '/registro',
});
// Cerrado (ver registroAbierto en lib/seo/sitio.ts): que Google no indexe la página de "escríbenos".
export const metadata: Metadata = registroAbierto() ? META : { ...META, robots: { index: false, follow: true } };

// Alta sin Bruno: el dueño crea cuenta, negocio y página solo. Mismo
// marco visual que /demo; el formulario va primero porque en teléfono es
// lo único que importa en esta página.
export default async function RegistroPage({ searchParams }: { searchParams: Promise<{ ref?: string | string[]; plan?: string | string[] }> }) {
  const { ref, plan } = await searchParams;
  return (
    <div className="min-h-screen bg-[#5B34E8] text-[#140F2E]">
      <section className="relative isolate overflow-hidden">
        <GridField />
        <MarketingNav tone="onViolet" />
        <div className="relative mx-auto max-w-xl px-4 pb-16 pt-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-white/70 hover:text-white">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Volver
          </Link>
          <h1 className="mt-6 font-[family-name:var(--font-display)] text-[clamp(2rem,8vw,3.2rem)] font-extrabold uppercase leading-[0.95] tracking-[-0.02em] text-white">
            Tu página de <span className="text-[#D4F23A]">reservas</span> en 10 minutos
          </h1>
          {registroAbierto() ? (
            <>
              <p className="mt-3 text-[15px] leading-relaxed text-[#E3DEFA]">15 días gratis, sin tarjeta. Tus clientes agendan solos, tú ves tus citas en el panel.</p>
              <div className="mt-8">
                <RegistroFlow refCode={typeof ref === 'string' ? ref.slice(0, 64) : undefined} initialPlan={typeof plan === 'string' ? plan : undefined} />
              </div>
            </>
          ) : (
            <>
              <p className="mt-3 text-[17px] leading-relaxed text-white">{MENSAJE_ALTA}</p>
              <div className="mt-8">
                <PillLink href={urlAlta(planDe(plan))} tone="lime" className="justify-between sm:justify-start">
                  {textoAlta()}
                </PillLink>
              </div>
            </>
          )}
        </div>
      </section>
      <Medicion />
    </div>
  );
}
