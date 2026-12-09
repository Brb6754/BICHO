import { redirect } from 'next/navigation';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { createAdminClient } from '@/lib/supabase/admin';
import { tenantShareUrl } from '@/lib/urls';
import { cargarCatalogo } from '@/lib/menu/datos';
import { agruparPorCategoria, menuActivo } from '@/lib/menu/logica';
import { PageHeader } from '@/components/tenant-dash/PageHeader';
import { MenuPanel } from '@/components/tenant-dash/MenuPanel';

export const dynamic = 'force-dynamic';

// MENÚ CON QR (db/066) — prender la carta, cuántas mesas y sus QR. Los
// productos se editan donde ya viven: Pedidos.
export default async function MenuDashPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { tenantId, role } = await requireTenantStaff(slug);
  const { data } = await createAdminClient().from('tenants').select('*').eq('id', tenantId).maybeSingle();
  const t = (data ?? {}) as Record<string, unknown>;
  // La carta ES el catálogo de Pedidos: sin Pedidos no hay de dónde sacarla (mismo gate que el menú lateral).
  if (t.pedidos_enabled !== true) redirect('/dashboard');

  const header = <PageHeader title="Menú con QR" description="Tu menú en el celular de tus clientes: escanean el QR de la mesa y lo ven. Sale de los productos que ya tienes en Pedidos." />;

  if (!('menu_enabled' in t)) {
    return (
      <div>
        {header}
        <div className="mt-8 rounded-2xl bg-surface p-6 ring-1 ring-border">
          <p className="text-[15px] font-medium text-ink">Falta correr una migración</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Corre <code className="rounded bg-ink/[0.06] px-1.5 py-0.5">db/066_menu.sql</code> en el SQL Editor de Supabase y recarga esta página.
          </p>
        </div>
      </div>
    );
  }

  const catalogo = await cargarCatalogo(tenantId);
  return (
    <div>
      {header}
      <MenuPanel
        slug={slug}
        esDueno={role === 'owner'}
        activo={t.menu_enabled === true}
        publicado={menuActivo(t)}
        mesas={typeof t.menu_mesas === 'number' ? t.menu_mesas : 0}
        url={`${tenantShareUrl(slug)}/menu`}
        resumen={{
          productos: catalogo.length,
          secciones: agruparPorCategoria(catalogo).filter((s) => s.categoria).length,
          agotados: catalogo.filter((p) => p.agotado).length,
        }}
      />
    </div>
  );
}
