import { createAdminClient } from '@/lib/supabase/admin';

// El catálogo público de pedidos (db/064) con lo que le agrega db/066
// (sección y agotado). Lo leen /menu y /pedir en el servidor con
// service_role y columnas explícitas: las tablas no tienen lectura pública.

export type PlatilloPublico = {
  id: string;
  nombre: string;
  descripcion: string;
  fotoUrl: string | null;
  categoria: string;
  agotado: boolean;
  creado: string;
  variantes: { id: string; nombre: string; precioCents: number; stock: number | null }[];
};

/** Productos visibles con al menos un precio, por nombre. */
export async function cargarCatalogo(tenantId: string): Promise<PlatilloPublico[]> {
  const db = createAdminClient();
  const [{ data: prodRows }, { data: varRows }, extras] = await Promise.all([
    db
      .from('pedido_productos')
      .select('id, nombre, descripcion, foto_url, created_at')
      .eq('tenant_id', tenantId)
      .eq('visible', true)
      .order('nombre'),
    db
      .from('pedido_variantes')
      .select('id, producto_id, nombre, precio_cents, stock, orden')
      .eq('tenant_id', tenantId)
      .order('orden'),
    // Consulta aparte: sin db/066 da 42703 y la carta sale sin secciones ni agotados, en vez de caerse.
    db.from('pedido_productos').select('id, categoria, agotado').eq('tenant_id', tenantId).eq('visible', true),
  ]);
  const extra = new Map((extras.error ? [] : (extras.data ?? [])).map((e) => [e.id as string, e]));

  return (prodRows ?? [])
    .map((p) => ({
      id: p.id as string,
      nombre: p.nombre as string,
      descripcion: (p.descripcion as string) ?? '',
      fotoUrl: (p.foto_url as string | null) ?? null,
      categoria: (extra.get(p.id)?.categoria as string | undefined) ?? '',
      agotado: extra.get(p.id)?.agotado === true,
      creado: p.created_at as string,
      variantes: (varRows ?? [])
        .filter((v) => v.producto_id === p.id)
        .map((v) => ({ id: v.id as string, nombre: v.nombre as string, precioCents: v.precio_cents as number, stock: v.stock as number | null })),
    }))
    .filter((p) => p.variantes.length > 0);
}
