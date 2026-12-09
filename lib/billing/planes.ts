// Los planes de bicho (Esencial/Negocio/Pro: decisión de Bruno, 2026-11-11; Emprendedor: dic 2026). Única fuente
// de verdad: precio, módulos incluidos y topes. Reemplaza el esquema viejo
// "$299 base + $200 por módulo". Puro: sin red, para poder probarlo.
//
// El plan vive en `tenants.plan` (columna de db/006, antes siempre
// 'standard'). Un valor que no sea uno de estos tres = negocio de antes de
// los planes: nada se bloquea y se cobra como hoy ($299).

import type { ProductosDelNegocio } from '@/lib/products';

export type PlanId = 'esencial' | 'emprendedor' | 'negocio' | 'pro';
export type Modulo = keyof ProductosDelNegocio;

// Ruleta de premios (db/065): gancho, incluida desde Esencial.
const ESENCIAL: Modulo[] = ['reservas', 'resico', 'ruleta'];
// Emprendedor (dic 2026, $399): para quien vende productos o da citas, o
// las dos cosas. Trae su catálogo con stock (pedidos) pero NO Inventario
// del equipo, comisiones ni lealtad. No es un subconjunto de Negocio
// (Negocio no tiene cotizaciones ni Copiloto): ver planBase.
const EMPRENDEDOR: Modulo[] = [...ESENCIAL, 'pedidos', 'menu', 'caja', 'cotizaciones', 'copiloto'];
// El menú con QR (db/066) vive donde vive el catálogo: mismos planes que pedidos.
const NEGOCIO: Modulo[] = [...ESENCIAL, 'caja', 'lealtad', 'regresan', 'inventario', 'comisiones', 'pedidos', 'menu'];
const PRO: Modulo[] = [...NEGOCIO, 'cotizaciones', 'reuniones', 'facturacion', 'copiloto'];

export const PLANES: Record<PlanId, { nombre: string; precio: number; modulos: Modulo[]; resumen: string }> = {
  esencial: { nombre: 'Esencial', precio: 299, modulos: ESENCIAL, resumen: 'Reservas, agenda, clientes, servicios, tu marca, y confirmación y recordatorio por WhatsApp.' },
  emprendedor: { nombre: 'Emprendedor', precio: 399, modulos: EMPRENDEDOR, resumen: 'Página de citas o de pedidos (o las dos), caja y corte, cotizaciones, Copiloto, RESICO y avisos por WhatsApp.' },
  negocio: { nombre: 'Negocio', precio: 499, modulos: NEGOCIO, resumen: 'Esencial + caja, lealtad, clientes que regresan, inventario y comisiones.' },
  pro: { nombre: 'Pro', precio: 799, modulos: PRO, resumen: 'Negocio + cotizaciones, reuniones, facturación (100 timbres/mes) y Copiloto.' },
};
export const PLAN_IDS = Object.keys(PLANES) as PlanId[];

/** Precio de los negocios sin plan nuevo (y de Esencial). */
export const PRECIO_LEGADO_MXN = 299;

// Fundador: los primeros 20 negocios que paguen Negocio se quedan en $299.
export const PRECIO_FUNDADOR_MXN = 299;
export const CUPO_FUNDADOR = 20;

// Topes mensuales (zona del negocio, se reinician el día 1).
export const TOPE_COPILOTO_MES = 500;
export const TOPE_TIMBRES_MES = 100;

// Confirmación y recordatorio de cita por WhatsApp: incluidos en los tres
// planes, desde el número compartido de bicho. Tope por negocio para
// proteger el costo de ese número; pasado el tope el aviso sale por correo
// (lib/whatsapp/send.ts). Mes calendario UTC, como el contador del panel.
export const TOPE_AVISOS_WHATSAPP_MES = 300;

// Add-on premium "Cotiza, cobra y factura por WhatsApp" (db/057). Va
// ENCIMA de Pro: requiere cotizaciones y el número propio del negocio.
// No se publica en la landing todavía; el cobro no está conectado a MP.
// precio por decidir; propuesta $1,499/mes
export const PRECIO_COTIZA_WHATSAPP_MXN = 1499;
export const ADDON_COTIZA_WHATSAPP = {
  nombre: 'Cotiza, cobra y factura por WhatsApp',
  precio: PRECIO_COTIZA_WHATSAPP_MXN,
  requiere: 'pro' as PlanId,
};

// Add-on "Boost de clientes" (db/058): llena huecos de la agenda con
// clientas que el negocio ya tiene (lista VIP de cancelaciones + horas
// flojas con descuento). Se vende ENCIMA de Negocio o Pro, con tope de
// mensajes al mes. El cobro todavía no está conectado a MP.
export const PRECIO_BOOST_MXN = 399;
export const TOPE_BOOST_MENSAJES_MES = 300;
export const ADDON_BOOST = {
  nombre: 'Boost de clientes',
  precio: PRECIO_BOOST_MXN,
  topeMensajes: TOPE_BOOST_MENSAJES_MES,
  planes: ['negocio', 'pro'] as PlanId[],
};

// Add-ons: se contratan en estos planes, pero cambiar de plan NO los
// prende (banderasDelPlan los salta): se pagan aparte.
const ADDON_PLANES: Partial<Record<Modulo, PlanId[]>> = { boost: ADDON_BOOST.planes };

// Módulos que no dependen del plan: posts está apagado como producto y
// WhatsApp (recepcionista + Cotiza) se gobierna con sus propios switches
// en /dashboard/whatsapp; banderasDelPlan no los toca.
const SIN_PLAN: Modulo[] = ['posts', 'whatsapp'];

/** Columna de `tenants` que prende cada módulo. */
export const COLUMNA_MODULO: Record<Modulo, string> = {
  reservas: 'reservas_enabled',
  cotizaciones: 'quotes_enabled',
  facturacion: 'facturacion_enabled',
  reuniones: 'reuniones_enabled',
  copiloto: 'copiloto_enabled',
  caja: 'caja_enabled',
  lealtad: 'lealtad_enabled',
  regresan: 'regresan_enabled',
  posts: 'posts_enabled',
  resico: 'resico_enabled',
  comisiones: 'comisiones_enabled',
  inventario: 'inventario_enabled',
  pedidos: 'pedidos_enabled',
  menu: 'menu_enabled',
  whatsapp: 'agente_whatsapp_enabled',
  boost: 'boost_vip_enabled',
  ruleta: 'ruleta_enabled',
};

export function planDe(raw: unknown): PlanId | null {
  return typeof raw === 'string' && Object.hasOwn(PLANES, raw) ? (raw as PlanId) : null;
}

/** Sin plan nuevo (null) todo se puede prender, como antes. */
export function moduloIncluido(plan: PlanId | null, modulo: Modulo): boolean {
  return plan === null || SIN_PLAN.includes(modulo) || (ADDON_PLANES[modulo]?.includes(plan) ?? PLANES[plan].modulos.includes(modulo));
}

/**
 * El plan cuyo contenido trae completo este plan, para "Todo lo de X, más:".
 * El anterior en la lista que sea subconjunto; Emprendedor no lo es de
 * Negocio, así que Negocio cuenta desde Esencial.
 */
export function planBase(plan: PlanId): PlanId | null {
  const i = PLAN_IDS.indexOf(plan);
  for (let j = i - 1; j >= 0; j--) {
    if (PLANES[PLAN_IDS[j]].modulos.every((m) => PLANES[plan].modulos.includes(m))) return PLAN_IDS[j];
  }
  return null;
}

/** El plan más barato que incluye el módulo (para "incluido en Pro"). */
export function planMinimoPara(modulo: Modulo): PlanId {
  return PLAN_IDS.find((p) => ADDON_PLANES[modulo]?.includes(p) ?? PLANES[p].modulos.includes(modulo)) ?? 'pro';
}

/** Lo que paga al mes un negocio ya dado de alta. */
export function precioMensual(plan: PlanId | null, precioFundador?: number | null): number {
  if (plan === null) return PRECIO_LEGADO_MXN;
  if (plan === 'negocio' && precioFundador != null) return precioFundador;
  return PLANES[plan].precio;
}

/**
 * Monto del checkout. `fundadoresUsados` = negocios que ya congelaron su
 * precio; si queda cupo, Negocio se ofrece a precio fundador.
 */
export function precioCheckout(
  plan: PlanId | null,
  precioFundador: number | null | undefined,
  fundadoresUsados: number
): { monto: number; fundador: boolean } {
  if (plan === 'negocio' && precioFundador == null && fundadoresUsados < CUPO_FUNDADOR) {
    return { monto: PRECIO_FUNDADOR_MXN, fundador: true };
  }
  return { monto: precioMensual(plan, precioFundador), fundador: plan === 'negocio' && precioFundador != null };
}

/** ¿Este cobro autorizado congela el precio fundador? */
export function congelaFundador(
  plan: PlanId | null,
  precioFundador: number | null | undefined,
  montoCobrado: number | null | undefined,
  fundadoresUsados: number
): boolean {
  return plan === 'negocio' && precioFundador == null && montoCobrado === PRECIO_FUNDADOR_MXN && fundadoresUsados < CUPO_FUNDADOR;
}

// Incluidos pero que el cambio de plan solo prende donde son el centro del
// plan: un salón que sube a Negocio no quiere "Pedidos" en su menú. Ahí se
// prenden desde el panel interno (ProductToggles); fuera del plan, se apagan.
// El menú no se prende solo en ningún plan: publicar la carta lo decide el dueño en /dashboard/menu.
const PRENDE_SOLO_EN: Partial<Record<Modulo, PlanId[]>> = { pedidos: ['emprendedor'], menu: [] };

/** Banderas a escribir al cambiar de plan: lo incluido prendido, lo demás apagado. */
export function banderasDelPlan(plan: PlanId): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const m of Object.keys(COLUMNA_MODULO) as Modulo[]) {
    if (SIN_PLAN.includes(m) || ADDON_PLANES[m]) continue;
    const incluido = PLANES[plan].modulos.includes(m);
    if (incluido && PRENDE_SOLO_EN[m] && !PRENDE_SOLO_EN[m]!.includes(plan)) continue;
    out[COLUMNA_MODULO[m]] = incluido;
  }
  return out;
}

/** Mensaje amable al llegar a un tope; null si aún hay espacio. */
export function mensajeTope(usadas: number, tope: number, que: 'copiloto' | 'timbres'): string | null {
  if (usadas < tope) return null;
  return que === 'copiloto'
    ? `Ya usaste las ${tope} preguntas del Copiloto de este mes. Se renuevan el día 1; si necesitas más, escríbenos y lo vemos.`
    : `Ya timbraste las ${tope} facturas incluidas este mes. Se renuevan el día 1; si necesitas más, escríbenos y lo vemos.`;
}
