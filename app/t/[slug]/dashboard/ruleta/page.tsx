import { createAdminClient } from '@/lib/supabase/admin';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { productosDe } from '@/lib/products';
import { tenantShareUrl } from '@/lib/urls';
import { appointmentWhen, longDate } from '@/lib/dates/tenantTime';
import { PageHeader } from '@/components/tenant-dash/PageHeader';
import { RuletaVista, type GiroFila } from '@/components/tenant-dash/RuletaVista';
import { QrSvg } from '@/components/ruleta/QrSvg';
import { cargarConfig } from '@/lib/ruleta/datos';
import { normalizarCodigo } from '@/lib/ruleta/logica';

export const dynamic = 'force-dynamic';

const LIMITE = 200;

// RULETA — premios con QR en el mostrador (db/065). En todos los planes.
export default async function RuletaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { slug } = await params;
  const q = normalizarCodigo((await searchParams).q);
  const { tenantId, timezone } = await requireTenantStaff(slug);
  const header = <PageHeader title="Ruleta de premios" description="Tus clientes escanean el QR, giran y ganan. Tú juntas sus WhatsApp." />;

  const db = createAdminClient();
  const { falta, config } = (await productosDe(slug)).ruleta ? await cargarConfig(db, tenantId) : { falta: true, config: null };
  if (falta || !config) {
    return (
      <div>
        {header}
        <div className="mt-8 rounded-2xl bg-surface p-6 ring-1 ring-border">
          {/* Sin db/065_ruleta.sql corrida (o el módulo apagado desde el panel interno). */}
          <p className="text-[15px] font-medium text-ink">Estamos terminando de activar la Ruleta en tu cuenta</p>
          <p className="mt-2 text-sm leading-relaxed text-muted">Falta un paso de nuestro lado. Escríbenos y te avisamos en cuanto quede lista.</p>
        </div>
      </div>
    );
  }

  let consulta = db
    .from('ruleta_giros')
    .select('id, nombre, telefono, premio, sin_premio, codigo, vence_at, canjeado_at, created_at')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(LIMITE);
  // `q` ya viene limpio (solo A-Z0-9): seguro dentro del patrón.
  if (q) consulta = consulta.ilike('codigo', `%${q}%`);
  const { data: filas } = await consulta;

  const ahora = new Date().getTime();
  const giros: GiroFila[] = (filas ?? []).map((g) => ({
    id: g.id,
    nombre: g.nombre,
    telefono: g.telefono,
    premio: g.premio,
    sinPremio: g.sin_premio,
    codigo: g.codigo,
    cuando: appointmentWhen(g.created_at, timezone),
    vence: g.vence_at ? longDate(g.vence_at, timezone) : null,
    vencido: g.vence_at ? new Date(g.vence_at).getTime() <= ahora : false,
    canjeado: Boolean(g.canjeado_at),
  }));

  const ruletaUrl = `${tenantShareUrl(slug)}/ruleta`;
  return (
    <div>
      {header}
      <RuletaVista
        slug={slug}
        config={config}
        giros={giros}
        q={q}
        ruletaUrl={ruletaUrl}
        posterUrl={`${ruletaUrl}/poster`}
        qr={<QrSvg value={ruletaUrl} label="Código QR de tu ruleta" className="h-full w-full" />}
      />
    </div>
  );
}
