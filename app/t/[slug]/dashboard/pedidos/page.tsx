import { redirect } from 'next/navigation';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { productosDe } from '@/lib/products';
import { cargarPedidos } from '@/lib/pedidos/datos';
import { tenantOrdersPageUrl } from '@/lib/urls';
import { PageHeader } from '@/components/tenant-dash/PageHeader';
import { PedidosBoard } from '@/components/tenant-dash/PedidosBoard';

export const dynamic = 'force-dynamic';

// PEDIDOS (db/064) — lo que le piden al negocio, su catálogo y sus ajustes.
export default async function PedidosPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { tenantId, timezone, role } = await requireTenantStaff(slug);
  if (!(await productosDe(slug)).pedidos) redirect('/dashboard');

  const datos = await cargarPedidos(tenantId, timezone);
  if ('faltaMigracion' in datos) {
    return (
      <div>
        <PageHeader title="Pedidos" description="Lo que te piden, en qué va cada pedido y tu catálogo." />
        <div className="mt-8 rounded-2xl bg-surface p-6 ring-1 ring-border">
          <p className="text-[15px] font-medium text-ink">Falta correr una migración</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Corre <code className="rounded bg-ink/[0.06] px-1.5 py-0.5">db/064_pedidos.sql</code> en el SQL Editor de Supabase y recarga esta página.
          </p>
        </div>
      </div>
    );
  }

  return (
    <PedidosBoard
      slug={slug}
      hoy={datos.hoy}
      pedidos={datos.pedidos}
      productos={datos.productos}
      ajustes={datos.ajustes}
      linkPublico={tenantOrdersPageUrl(slug)}
      esDueno={role === 'owner'}
    />
  );
}
