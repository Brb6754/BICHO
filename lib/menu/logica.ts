import { moduloIncluido, planDe } from '@/lib/billing/planes';

// Menú digital con QR (db/066). Puro: sin red, para poder probarlo.

export const MAX_MESAS = 200;
const MAX_MESA_URL = 999;
export const MAX_CATEGORIA = 40;

/**
 * ¿Se sirve /menu? El dueño lo prendió, su plan lo incluye y Pedidos está
 * prendido: la carta ES el catálogo de pedidos y solo se edita ahí.
 */
export function menuActivo(t: Record<string, unknown> | null | undefined): boolean {
  return t?.menu_enabled === true && t?.pedidos_enabled === true && moduloIncluido(planDe(t?.plan), 'menu');
}

/** `?mesa=5` → 5. Cualquier otra cosa (vacío, "5a", 0, repetido) → null: no se enseña nada. */
export function parseMesa(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string' || !/^\d{1,3}$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n >= 1 && n <= MAX_MESA_URL ? n : null;
}

/** Lo que escribe el dueño en "¿Cuántas mesas tienes?". Vacío = 0. */
export function parseMesas(texto: string): { ok: true; mesas: number } | { ok: false; error: string } {
  const t = (texto ?? '').trim();
  if (!t) return { ok: true, mesas: 0 };
  if (!/^\d+$/.test(t) || Number(t) > MAX_MESAS) return { ok: false, error: `Escribe un número de mesas del 0 al ${MAX_MESAS}.` };
  return { ok: true, mesas: Number(t) };
}

/** Espacios de más fuera; tope de la columna. */
export function normalizarCategoria(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, MAX_CATEGORIA) : '';
}

export type ConCategoria = { categoria: string; creado: string };
export type Seccion<T> = { categoria: string; productos: T[] };

/**
 * Agrupa por sección sin cambiar el orden de los productos dentro de cada
 * una. Las secciones salen en el orden de su primer producto creado (el
 * orden en que el dueño armó su carta); "bebidas" y "Bebidas" son la misma.
 * Lo que no tiene sección va al final, como "Más".
 */
export function agruparPorCategoria<T extends ConCategoria>(productos: T[]): Seccion<T>[] {
  const grupos = new Map<string, Seccion<T> & { desde: string }>();
  for (const p of productos) {
    const nombre = normalizarCategoria(p.categoria);
    const clave = nombre.toLocaleLowerCase('es');
    const g = grupos.get(clave);
    if (g) {
      g.productos.push(p);
      if (p.creado < g.desde) g.desde = p.creado;
    } else {
      grupos.set(clave, { categoria: nombre, productos: [p], desde: p.creado });
    }
  }
  return [...grupos.values()]
    .sort((a, b) => (a.categoria === '' ? 1 : 0) - (b.categoria === '' ? 1 : 0) || a.desde.localeCompare(b.desde))
    .map(({ categoria, productos }) => ({ categoria, productos }));
}
