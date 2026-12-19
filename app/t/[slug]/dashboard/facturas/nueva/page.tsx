import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { productosDe } from '@/lib/products';
import { PageHeader } from '@/components/tenant-dash/PageHeader';
import { cotizacionesConIva } from '@/lib/quotes/preciosIva';
import { computeTotals, formatMoney, formatFolio } from '@/lib/quotes/totals';
import { NuevaFacturaForm, type CotizacionFacturable } from '../NuevaFacturaForm';
import { AvisoPrueba, CargandoConexion, Conexion } from '../conexion/Conexion';
import { leerCredencial } from '@/lib/billing/credenciales';

export const dynamic = 'force-dynamic';

// Qué se puede facturar: solo lo ACEPTADO y sin factura viva.
//
// Lo primero porque facturar algo que el cliente no aceptó es emitir un
// comprobante fiscal de una venta que no ocurrió. Lo segundo porque una
// cotización no puede tener dos CFDI — el índice de db/036 lo impide de
// todos modos, pero ofrecerla y que reviente es peor que no ofrecerla.
export default async function NuevaFacturaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ cotizacion?: string }>;
}) {
  const { slug } = await params;
  const { cotizacion } = await searchParams;

  const productos = await productosDe(slug);
  if (!productos.facturacion) redirect('/dashboard');

  const { tenantId, role } = await requireTenantStaff(slug);
  const db = createAdminClient();

  const cred = await leerCredencial(db, tenantId);

  const { data: quotes } = await db
    .from('quotes')
    .select('id, folio, customer_name, tax_rate, discount_cents')
    .eq('tenant_id', tenantId)
    .eq('status', 'accepted')
    .order('folio', { ascending: false });

  const ids = (quotes ?? []).map((q) => q.id);

  const { data: items } = ids.length
    ? await db.from('quote_items').select('quote_id, quantity, unit_price_cents').in('quote_id', ids)
    : { data: [] as { quote_id: string; quantity: number; unit_price_cents: number }[] };

  const { data: yaFacturadas } = ids.length
    ? await db.from('invoices').select('quote_id').in('quote_id', ids).in('status', ['draft', 'stamped'])
    : { data: [] as { quote_id: string | null }[] };

  const conIva = await cotizacionesConIva(db, ids);
  const ocupadas = new Set((yaFacturadas ?? []).map((i) => i.quote_id));

  const facturables: CotizacionFacturable[] = (quotes ?? [])
    .filter((q) => !ocupadas.has(q.id))
    .map((q) => ({
      id: q.id,
      folio: formatFolio(q.folio),
      customerName: q.customer_name,
      total: formatMoney(
        computeTotals(
          (items ?? [])
            .filter((i) => i.quote_id === q.id)
            .map((i) => ({ description: '', quantity: Number(i.quantity), unitPriceCents: i.unit_price_cents })),
          { discountCents: q.discount_cents, taxRate: Number(q.tax_rate), pricesIncludeTax: conIva.has(q.id) }
        ).totalCents
      ),
    }));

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
        <PageHeader
          title="Hacer una factura"
          description={cred?.live ? 'Tres pasos y queda registrada en el SAT.' : 'Se hace en tres pasos.'}
        />
      </div>

      {!cred?.apiKey ? (
        <Suspense fallback={<CargandoConexion />}>
          <Conexion slug={slug} tenantId={tenantId} role={role} />
        </Suspense>
      ) : (
        <>
          {!cred.live && <AvisoPrueba />}
          <div className="mt-5">
            <NuevaFacturaForm slug={slug} cotizaciones={facturables} preseleccion={cotizacion} prueba={!cred.live} />
          </div>
        </>
      )}
    </div>
  );
}
