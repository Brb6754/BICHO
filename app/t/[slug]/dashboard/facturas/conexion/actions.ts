'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { StaffAccessError, requireTenantStaff } from '@/lib/auth/tenantStaff';
import { createAdminClient } from '@/lib/supabase/admin';
import { productosDe } from '@/lib/products';
import { LOGO_MAX_BYTES, sniffImageType } from '@/lib/branding/logoUpload';
import {
  activarFacturasReales,
  consultarOrganizacion,
  guardarDatosFiscales,
  subirLogo,
  subirSello,
  type FormDatosFiscales,
  type Resultado,
} from '@/lib/billing/organizacion';

// Conectar el negocio para facturar. Cada action es un POST alcanzable:
// el dueño se comprueba AQUÍ, en todas, y el negocio sale de esa
// comprobación. Los errores se regresan y no se lanzan, porque en
// producción Next le borra el mensaje a lo que se lanza.

export type ResultadoPaso = { ok: true; rfc: string | null; manifiesto: boolean } | { ok: false; error: string };

async function comoDueno(
  slug: string,
  paso: string,
  hacer: (db: SupabaseClient, tenantId: string) => Promise<Resultado>
): Promise<ResultadoPaso> {
  try {
    const { tenantId, role } = await requireTenantStaff(slug);
    if (role !== 'owner') return { ok: false, error: 'Solo la dueña o el dueño del negocio puede conectar las facturas.' };
    if (!(await productosDe(slug)).facturacion) return { ok: false, error: 'Este negocio no tiene contratada la facturación.' };

    const r = await hacer(createAdminClient(), tenantId);
    if (!r.ok) return r;
    revalidatePath(`/t/${slug}/dashboard`, 'layout');
    const pendientes = r.org.pending_steps?.map((p) => p.type);
    return {
      ok: true,
      rfc: r.org.legal?.tax_id ?? null,
      manifiesto: r.org.is_production_ready === true || (pendientes !== undefined && !pendientes.includes('manifiesto')),
    };
  } catch (e) {
    if (e instanceof StaffAccessError) return { ok: false, error: e.message };
    // Solo el tipo de error: por aquí pasan un sello digital y su contraseña.
    console.error('[facturacion] paso de conexión', { paso, error: e instanceof Error ? e.name : 'desconocido' });
    return { ok: false, error: 'No pudimos guardar el cambio. Inténtalo otra vez en un momento.' };
  }
}

export async function guardarDatosAction(slug: string, form: FormData): Promise<ResultadoPaso> {
  const datos = Object.fromEntries([...form].filter(([, v]) => typeof v === 'string')) as Partial<FormDatosFiscales>;
  return comoDueno(slug, 'datos', (db, tenantId) => guardarDatosFiscales(db, tenantId, datos));
}

export async function subirSelloAction(slug: string, form: FormData): Promise<ResultadoPaso> {
  return comoDueno(slug, 'sello', (db, tenantId) =>
    subirSello(db, tenantId, { cer: form.get('cer'), key: form.get('key'), password: form.get('password') })
  );
}

export async function subirLogoAction(slug: string, form: FormData): Promise<ResultadoPaso> {
  return comoDueno(slug, 'logo', async (db, tenantId) => {
    const file = form.get('logo');
    if (!(file instanceof File) || !file.size || file.size > LOGO_MAX_BYTES) return { ok: false, error: 'Elige tu logo en JPG o PNG, de menos de 2 MB.' };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = sniffImageType(bytes);
    if (mime !== 'image/jpeg' && mime !== 'image/png') return { ok: false, error: 'Elige tu logo en JPG o PNG.' };
    return subirLogo(db, tenantId, { bytes, mime });
  });
}

export async function revisarConexionAction(slug: string): Promise<ResultadoPaso> {
  return comoDueno(slug, 'revisar', consultarOrganizacion);
}

export async function activarAction(slug: string): Promise<ResultadoPaso> {
  return comoDueno(slug, 'activar', activarFacturasReales);
}
