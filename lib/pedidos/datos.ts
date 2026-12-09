import { createAdminClient } from '@/lib/supabase/admin';
import { dayKey } from '@/lib/dates/tenantTime';
import type { EstadoPedido } from '@/lib/pedidos/logica';

// Lo que /dashboard/pedidos necesita de la base. service_role filtrando
// por tenant_id; quien llama ya pasó por requireTenantStaff.

export type PedidoPanel = {
  id: string;
  folio: number;
  estado: EstadoPedido;
  nombre: string;
  telefono: string;
  email: string | null;
  entrega: 'recoger' | 'domicilio';
  direccion: string;
  fecha: string;
  notas: string;
  totalCents: number;
  pagado: boolean;
  metodoPago: string | null;
  creado: string;
  items: { producto: string; variante: string; cantidad: number; precioCents: number }[];
};

export type VariantePanel = { id: string; nombre: string; precioCents: number; stock: number | null };
export type ProductoPanel = {
  id: string;
  nombre: string;
  descripcion: string;
  fotoUrl: string | null;
  visible: boolean;
  /** Sección del menú y agotado (db/066); '' y false sin la migración. */
  categoria: string;
  agotado: boolean;
  variantes: VariantePanel[];
};
export type AjustesPedidos = { cupo: number | null; domicilio: boolean; citas: boolean };

export type DatosPedidos =
  | { hoy: string; pedidos: PedidoPanel[]; productos: ProductoPanel[]; ajustes: AjustesPedidos }
  | { faltaMigracion: true };

export async function cargarPedidos(tenantId: string, timezone: string | null, now = new Date()): Promise<DatosPedidos> {
  const db = createAdminClient();
  const [pedRes, prodRes, varRes, tenRes] = await Promise.all([
    db
      .from('pedidos')
      .select('id, folio, estado, nombre, telefono, email, entrega, direccion, fecha, notas, total_cents, pagado_at, metodo_pago, created_at, pedido_items(producto_nombre, variante_nombre, cantidad, precio_cents, position)')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      // shortcut: los 300 más recientes; con más volumen, paginar por fecha.
      .limit(300),
    // `*`: trae categoria/agotado (db/066) si ya existen, sin tronar si no.
    db.from('pedido_productos').select('*').eq('tenant_id', tenantId).order('nombre'),
    db.from('pedido_variantes').select('id, producto_id, nombre, precio_cents, stock, orden').eq('tenant_id', tenantId).order('orden'),
    db.from('tenants').select('*').eq('id', tenantId).maybeSingle(),
  ]);
  // Sin db/064 las tablas no existen: la pantalla lo dice en vez de caerse.
  if (pedRes.error || prodRes.error || varRes.error) return { faltaMigracion: true };

  const t = tenRes.data ?? {};
  return {
    hoy: dayKey(now, timezone),
    pedidos: (pedRes.data ?? []).map((p) => ({
      id: p.id,
      folio: p.folio,
      estado: p.estado as EstadoPedido,
      nombre: p.nombre,
      telefono: p.telefono,
      email: p.email,
      entrega: p.entrega,
      direccion: p.direccion ?? '',
      fecha: p.fecha,
      notas: p.notas ?? '',
      totalCents: p.total_cents,
      pagado: p.pagado_at != null,
      metodoPago: p.metodo_pago,
      creado: p.created_at,
      items: ((p.pedido_items ?? []) as { producto_nombre: string; variante_nombre: string; cantidad: number; precio_cents: number; position: number }[])
        .sort((a, b) => a.position - b.position)
        .map((i) => ({ producto: i.producto_nombre, variante: i.variante_nombre, cantidad: i.cantidad, precioCents: i.precio_cents })),
    })),
    productos: (prodRes.data ?? []).map((p) => ({
      id: p.id,
      nombre: p.nombre,
      descripcion: p.descripcion ?? '',
      fotoUrl: p.foto_url,
      visible: p.visible,
      categoria: typeof p.categoria === 'string' ? p.categoria : '',
      agotado: p.agotado === true,
      variantes: (varRes.data ?? [])
        .filter((v) => v.producto_id === p.id)
        .map((v) => ({ id: v.id, nombre: v.nombre, precioCents: v.precio_cents, stock: v.stock })),
    })),
    ajustes: {
      cupo: typeof t.pedidos_por_dia === 'number' ? t.pedidos_por_dia : null,
      domicilio: t.pedidos_domicilio === true,
      citas: t.reservas_enabled !== false,
    },
  };
}
