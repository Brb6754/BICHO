import { createAdminClient } from '@/lib/supabase/admin';
import { leerCredencial } from '@/lib/billing/credenciales';
import { conexionDisponible, consultarOrganizacion, estadoDe } from '@/lib/billing/organizacion';
import { productosDe } from '@/lib/products';
import { PasosConectar } from './PasosConectar';

// En qué va la conexión del negocio para facturar. La enseñan la lista de
// facturas, "Hacer una factura" (si alguien entra directo) y su propia
// página. Le pregunta a Facturapi en cada carga: la carta manifiesto se
// firma allá y nadie nos avisa.
export async function Conexion({ slug, tenantId, role }: { slug: string; tenantId: string; role: string }) {
  if (role !== 'owner') {
    return (
      <Aviso titulo="Falta conectar las facturas">
        Solo la dueña o el dueño del negocio puede conectarlas, porque se usan sus datos del SAT. Pídele que entre a esta
        misma sección con su cuenta.
      </Aviso>
    );
  }
  if (!conexionDisponible()) {
    return (
      <Aviso titulo="Todavía no está disponible">
        Estamos terminando de preparar las facturas para tu negocio. No es nada que hayas hecho tú: escríbenos y te avisamos
        en cuanto lo puedas conectar.
      </Aviso>
    );
  }

  const db = createAdminClient();
  const cred = await leerCredencial(db, tenantId);
  if (cred?.apiKey && !cred.organizationId) {
    return (
      <Aviso titulo="Tu negocio ya está conectado">
        Lo conectamos nosotros. Si cambió algo en tus datos del SAT o en tu sello digital, escríbenos y lo actualizamos.
      </Aviso>
    );
  }

  const consulta = cred?.organizationId ? await consultarOrganizacion(db, tenantId) : null;
  if (consulta && !consulta.ok) {
    return <Aviso titulo="No pudimos revisar cómo va tu conexión">{consulta.error} Lo que ya guardaste sigue ahí.</Aviso>;
  }

  const estado = estadoDe(consulta?.org ?? null, cred?.live ?? false);
  if (!estado.legal.nombre) {
    const { data } = await db.from('tenants').select('name').eq('id', tenantId).maybeSingle();
    estado.legal.nombre = data?.name ?? '';
  }
  const { resico } = await productosDe(slug);
  return <PasosConectar slug={slug} estado={estado} guiaResico={resico} />;
}

function Aviso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 rounded-3xl bg-surface p-5 ring-1 ring-border sm:p-7">
      <h2 className="text-[17px] font-semibold tracking-tight text-ink">{titulo}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">{children}</p>
    </section>
  );
}

/** Siempre a la vista mientras las facturas sean de mentiras. */
export function AvisoPrueba() {
  return (
    <p className="mt-8 rounded-2xl bg-warning-soft p-4 text-[15px] leading-relaxed text-ink ring-1 ring-border">
      <strong className="font-semibold">Modo de prueba: estas facturas no tienen validez fiscal.</strong> Sirven para
      practicar, no para dárselas a un cliente.
    </p>
  );
}

export function CargandoConexion() {
  return (
    <p role="status" className="mt-8 rounded-3xl bg-surface p-5 text-[15px] text-muted ring-1 ring-border sm:p-7">
      Revisando cómo va tu conexión con el SAT…
    </p>
  );
}
