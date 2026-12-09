import type { SupabaseClient } from '@supabase/supabase-js';
import { DIAS_ENTRE_GIROS_DEFAULT, VIGENCIA_DEFAULT, limpiarPremios, type ConfigRuleta } from './logica';

/** 42P01 tabla no existe / PGRST205 PostgREST no la ve: db/065 sin correr. */
export const faltaTabla = (e: { code?: string } | null | undefined) => e?.code === '42P01' || e?.code === 'PGRST205';

/** La config de la ruleta (service_role). Sin fila: apagada y sin premios. */
export async function cargarConfig(db: SupabaseClient, tenantId: string): Promise<{ falta: boolean; config: ConfigRuleta }> {
  const { data, error } = await db.from('ruleta_config').select('*').eq('tenant_id', tenantId).maybeSingle();
  return {
    falta: faltaTabla(error),
    config: {
      activa: data?.activa === true,
      premios: limpiarPremios(data?.premios),
      vigenciaDias: data?.vigencia_dias ?? VIGENCIA_DEFAULT,
      diasEntreGiros: data?.dias_entre_giros ?? DIAS_ENTRE_GIROS_DEFAULT,
    },
  };
}
