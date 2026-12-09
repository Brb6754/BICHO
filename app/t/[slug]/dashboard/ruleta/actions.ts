'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { productosDe } from '@/lib/products';
import { faltaTabla } from '@/lib/ruleta/datos';
import { validarConfig } from '@/lib/ruleta/logica';

// Acciones de la Ruleta (db/065). Todas: requireTenantStaff + módulo
// prendido + service_role filtrando SIEMPRE por tenant_id.

type Resp = { ok: true } | { ok: false; error: string };

async function acceso(slug: string) {
  const staff = await requireTenantStaff(slug);
  if (!(await productosDe(slug)).ruleta) throw new Error('La ruleta todavía no está activa en tu cuenta. Escríbenos y la activamos.');
  return staff;
}

function err(error: { code?: string; message: string }): Resp {
  if (faltaTabla(error)) return { ok: false, error: 'La ruleta todavía no está activa en tu cuenta. Escríbenos y la activamos.' };
  console.error('ruleta', error);
  return { ok: false, error: 'No se pudo guardar. Inténtalo otra vez en un momento.' };
}

function listo(slug: string): Resp {
  revalidatePath(`/t/${slug}/dashboard/ruleta`);
  revalidatePath(`/t/${slug}/ruleta`);
  return { ok: true };
}

export async function guardarRuleta(
  slug: string,
  datos: { activa: boolean; premios: unknown; vigenciaDias: number; diasEntreGiros: number }
): Promise<Resp> {
  try {
    const { tenantId } = await acceso(slug);
    const v = validarConfig(datos);
    if (!v.ok) return v;
    const { error } = await createAdminClient().from('ruleta_config').upsert({
      tenant_id: tenantId,
      activa: v.config.activa,
      premios: v.config.premios,
      vigencia_dias: v.config.vigenciaDias,
      dias_entre_giros: v.config.diasEntreGiros,
      updated_at: new Date().toISOString(),
    });
    return error ? err(error) : listo(slug);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'No se pudo guardar.' };
  }
}

export async function marcarCanjeado(slug: string, giroId: string): Promise<Resp> {
  try {
    const { tenantId, userId } = await acceso(slug);
    // Una sola escritura condicionada: dos clics no canjean dos veces, y
    // un código vencido o de otro negocio no se toca.
    const { data, error } = await createAdminClient()
      .from('ruleta_giros')
      .update({ canjeado_at: new Date().toISOString(), canjeado_por: userId })
      .eq('id', giroId)
      .eq('tenant_id', tenantId)
      .not('codigo', 'is', null)
      .is('canjeado_at', null)
      .gt('vence_at', new Date().toISOString())
      .select('id');
    if (error) return err(error);
    if (!data?.length) return { ok: false, error: 'Ese código ya se canjeó, ya venció o no es de este negocio.' };
    return listo(slug);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'No se pudo guardar.' };
  }
}
