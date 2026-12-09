'use server';

import { revalidatePath } from 'next/cache';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { createAdminClient } from '@/lib/supabase/admin';
import { moduloIncluido, planDe } from '@/lib/billing/planes';
import { parseMesas } from '@/lib/menu/logica';

// Ajustes del menú con QR (db/066). Mismo patrón que pedidos/actions.ts:
// requireTenantStaff, solo el dueño, service_role con tenant_id.

type Resultado = { ok: true } | { ok: false; error: string };

export async function guardarMenu(slug: string, input: { activo: boolean; mesas: string }): Promise<Resultado> {
  try {
    const { tenantId, role } = await requireTenantStaff(slug);
    if (role !== 'owner') return { ok: false, error: 'Solo el dueño puede cambiar el menú.' };
    const m = parseMesas(input.mesas);
    if (!m.ok) return m;

    const db = createAdminClient();
    const { data: t } = await db.from('tenants').select('*').eq('id', tenantId).maybeSingle();
    if (input.activo === true) {
      if (t?.pedidos_enabled !== true) return { ok: false, error: 'Prende Pedidos primero: tu menú sale de ese catálogo.' };
      if (!moduloIncluido(planDe(t?.plan), 'menu')) return { ok: false, error: 'Tu plan no incluye el menú con QR. Revisa Mi plan.' };
    }

    const { error } = await db.from('tenants').update({ menu_enabled: input.activo === true, menu_mesas: m.mesas }).eq('id', tenantId);
    if (error) {
      return { ok: false, error: error.code === '42703' ? 'Falta correr db/066_menu.sql en Supabase.' : 'No se pudo guardar. Intenta de nuevo.' };
    }
    revalidatePath(`/t/${slug}/dashboard/menu`);
    revalidatePath(`/t/${slug}/menu`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'No se pudo guardar.' };
  }
}
