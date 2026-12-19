import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { productosDe } from '@/lib/products';
import { PageHeader } from '@/components/tenant-dash/PageHeader';
import { CargandoConexion, Conexion } from './Conexion';

export const dynamic = 'force-dynamic';

// Para volver a entrar cuando ya está conectado: el sello vence cada 4
// años y los datos del SAT cambian. Mientras falta conectar, lo mismo sale
// directo en la lista de facturas.
export default async function ConexionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!(await productosDe(slug)).facturacion) redirect('/dashboard');
  const { tenantId, role } = await requireTenantStaff(slug);

  return (
    <div>
      <Link
        href="/dashboard/facturas"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Facturas
      </Link>
      <div className="mt-2">
        <PageHeader title="Datos y sello" description="Con qué datos del SAT salen tus facturas." />
      </div>
      <Suspense fallback={<CargandoConexion />}>
        <Conexion slug={slug} tenantId={tenantId} role={role} />
      </Suspense>
    </div>
  );
}
