// Modo pedidos (db/064): lo puro, sin red, para poder probarlo.
//
// Lo usan la API pública (validar el body), el panel (transiciones y
// mensajes) y el carrito del navegador (totales). Las mismas reglas viven
// en las funciones SQL; aquí se adelantan para dar un error claro antes de
// llegar a la base, y la base sigue siendo la última cerradura.

import { lineTotalCents } from '@/lib/quotes/totals';
import { toE164Mx } from '@/lib/whatsapp/phone';

export const ESTADOS = ['nuevo', 'confirmado', 'listo', 'entregado', 'cancelado'] as const;
export type EstadoPedido = (typeof ESTADOS)[number];

/** Igual que pedido_cambiar_estado (db/064). */
export const ESTADO_SIGUIENTE: Record<EstadoPedido, EstadoPedido[]> = {
  nuevo: ['confirmado', 'cancelado'],
  confirmado: ['listo', 'cancelado'],
  listo: ['entregado', 'cancelado'],
  entregado: [],
  cancelado: [],
};

export const ESTADO_LABEL: Record<EstadoPedido, string> = {
  nuevo: 'Nuevo',
  confirmado: 'Confirmado',
  listo: 'Listo',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

export function puedeCambiar(de: EstadoPedido, a: EstadoPedido): boolean {
  return ESTADO_SIGUIENTE[de].includes(a);
}

/** El paso "hacia adelante" (el botón grande del panel); null si ya terminó. */
export function siguientePaso(de: EstadoPedido): EstadoPedido | null {
  return ESTADO_SIGUIENTE[de].find((e) => e !== 'cancelado') ?? null;
}

/** Cupo por día: null = sin límite. Cuenta los pedidos no cancelados de esa fecha. */
export function hayCupo(ocupados: number, cupo: number | null | undefined): boolean {
  return cupo == null || ocupados < cupo;
}

export type LineaCarrito = { cantidad: number; precioCents: number };

export function totalPedidoCents(lineas: LineaCarrito[]): number {
  return lineas.reduce((s, l) => s + lineTotalCents({ description: '', quantity: l.cantidad, unitPriceCents: l.precioCents }), 0);
}

export type Entrega = 'recoger' | 'domicilio';

export type PedidoPublico = {
  nombre: string;
  telefono: string;
  email: string | null;
  entrega: Entrega;
  direccion: string;
  fecha: string;
  notas: string;
  items: { variante_id: string; cantidad: number }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_CANTIDAD = 99;
export const MAX_LINEAS = 30;
/** Hasta cuántos días adelante se puede pedir. */
export const DIAS_MAX_ADELANTE = 90;

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function texto(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * Valida el body de /api/pedidos. `hoy` es el día del negocio (su zona);
 * `domicilio` si el negocio acepta envío. Nunca confía en precios ni
 * nombres del body: solo se queda con variante y cantidad, y junta las
 * líneas repetidas.
 */
export function validarPedidoPublico(
  body: Record<string, unknown>,
  { hoy, domicilio }: { hoy: string; domicilio: boolean }
): { ok: true; pedido: PedidoPublico } | { ok: false; error: string } {
  const nombre = texto(body.nombre);
  const telefono = texto(body.telefono);
  if (!nombre || nombre.length > 200) return { ok: false, error: 'Escribe tu nombre.' };
  if (!telefono || telefono.length > 40 || !toE164Mx(telefono)) {
    return { ok: false, error: 'Escribe un teléfono válido, por ejemplo 618 123 4567.' };
  }

  const emailRaw = texto(body.email);
  if (emailRaw && (emailRaw.length > 200 || !EMAIL.test(emailRaw))) return { ok: false, error: 'Revisa tu correo.' };

  const entrega = body.entrega === 'domicilio' ? 'domicilio' : body.entrega === 'recoger' ? 'recoger' : null;
  if (!entrega) return { ok: false, error: 'Elige si recoges o te lo llevan.' };
  if (entrega === 'domicilio' && !domicilio) return { ok: false, error: 'Este negocio no hace envíos a domicilio.' };
  const direccion = entrega === 'domicilio' ? texto(body.direccion) : '';
  if (entrega === 'domicilio' && !direccion) return { ok: false, error: 'Escribe la dirección de entrega.' };
  if (direccion.length > 300) return { ok: false, error: 'La dirección es muy larga.' };

  const fecha = texto(body.fecha);
  if (!FECHA.test(fecha) || Number.isNaN(Date.parse(`${fecha}T00:00:00Z`))) return { ok: false, error: 'Elige una fecha.' };
  if (fecha < hoy) return { ok: false, error: 'Elige una fecha de hoy en adelante.' };
  if (fecha > sumarDias(hoy, DIAS_MAX_ADELANTE)) return { ok: false, error: `Solo se pueden hacer pedidos hasta ${DIAS_MAX_ADELANTE} días adelante.` };

  const notas = texto(body.notas);
  if (notas.length > 500) return { ok: false, error: 'Las notas son muy largas (máximo 500 letras).' };

  if (!Array.isArray(body.items) || body.items.length === 0) return { ok: false, error: 'Tu pedido está vacío.' };
  const porVariante = new Map<string, number>();
  for (const raw of body.items as unknown[]) {
    const it = (raw ?? {}) as Record<string, unknown>;
    const id = typeof it.variante_id === 'string' ? it.variante_id : '';
    const cantidad = it.cantidad;
    if (!UUID.test(id) || typeof cantidad !== 'number' || !Number.isInteger(cantidad) || cantidad < 1) {
      return { ok: false, error: 'Revisa los productos de tu pedido.' };
    }
    porVariante.set(id, (porVariante.get(id) ?? 0) + cantidad);
  }
  if (porVariante.size > MAX_LINEAS) return { ok: false, error: `Máximo ${MAX_LINEAS} productos distintos por pedido.` };
  const items = [...porVariante].map(([variante_id, cantidad]) => ({ variante_id, cantidad }));
  if (items.some((i) => i.cantidad > MAX_CANTIDAD)) return { ok: false, error: `Máximo ${MAX_CANTIDAD} piezas de cada producto.` };

  return {
    ok: true,
    pedido: { nombre, telefono, email: emailRaw || null, entrega, direccion, fecha, notas, items },
  };
}

/** Traduce los errores de las funciones SQL de db/064 a algo que se entienda. */
export function mensajePedido(pgMessage: string): string {
  const stock = /pedidos: sin stock \((.*)\|(\d+)\)/.exec(pgMessage);
  if (stock) {
    const [, nombre, quedan] = stock;
    return quedan === '0' ? `Ya no hay ${nombre}.` : `De ${nombre} solo quedan ${quedan}.`;
  }
  if (pgMessage.includes('pedidos: sin cupo')) return 'Ya no hay cupo para ese día. Elige otra fecha.';
  if (pgMessage.includes('pedidos: producto no disponible')) return 'Uno de los productos ya no está disponible. Recarga la página.';
  if (pgMessage.includes('pedidos: negocio sin pedidos')) return 'Este negocio no está recibiendo pedidos.';
  if (pgMessage.includes('pedidos: cambio inválido')) return 'Ese cambio de estado no se puede hacer. Recarga la página.';
  if (pgMessage.includes('pedidos: pedido cancelado')) return 'Ese pedido está cancelado.';
  if (pgMessage.includes('pedidos: pedido no encontrado')) return 'Ese pedido ya no existe.';
  return 'No se pudo guardar. Revisa tu internet e inténtalo otra vez.';
}

/** "Chocolate · Grande" o solo el producto si la variante es la única. */
export function nombreLinea(producto: string, variante: string): string {
  return variante ? `${producto} · ${variante}` : producto;
}

export type VarianteInput = { id?: string; nombre: string; precio: string; stock: string; stockOriginal?: number | null };
export type VarianteLimpia = { id?: string; nombre: string; precioCents: number; stock: number | null; stockOriginal?: number | null };

/** "150" / "$1,250.50" → centavos; vacío o inválido → null. Precio 0 permitido (regalo, muestra). */
function centavos(texto: string): number | null {
  const limpio = (texto ?? '').replace(/[\s$,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const c = Math.round(Number(limpio) * 100);
  return c <= 100_000_000 ? c : null;
}

/**
 * Las variantes que manda el formulario del catálogo. Una sola puede ir
 * sin nombre (el producto tal cual); con varias, todas con nombre y sin
 * repetir. Stock vacío = sin control (se hace sobre pedido).
 */
export function validarVariantes(raw: VarianteInput[]): { ok: true; variantes: VarianteLimpia[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'Agrega al menos un precio.' };
  if (raw.length > 20) return { ok: false, error: 'Máximo 20 opciones por producto.' };
  const out: VarianteLimpia[] = [];
  const nombres = new Set<string>();
  for (const v of raw) {
    const nombre = (v.nombre ?? '').trim().slice(0, 60);
    if (raw.length > 1 && !nombre) return { ok: false, error: 'Ponle nombre a cada opción (por ejemplo: Chica, Grande).' };
    if (nombres.has(nombre.toLowerCase())) return { ok: false, error: `La opción «${nombre}» está repetida.` };
    nombres.add(nombre.toLowerCase());
    const precioCents = centavos(v.precio);
    if (precioCents === null) return { ok: false, error: `Escribe el precio${nombre ? ` de ${nombre}` : ''}, por ejemplo 150.` };
    const st = (v.stock ?? '').trim();
    let stock: number | null = null;
    if (st) {
      if (!/^\d+$/.test(st) || Number(st) > 100_000) return { ok: false, error: `El stock${nombre ? ` de ${nombre}` : ''} tiene que ser un número entero, por ejemplo 10.` };
      stock = Number(st);
    }
    out.push({ id: v.id || undefined, nombre, precioCents, stock, stockOriginal: v.stockOriginal });
  }
  return { ok: true, variantes: out };
}
