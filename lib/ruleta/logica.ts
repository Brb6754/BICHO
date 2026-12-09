// Ruleta de premios con QR (db/065). Lógica pura: sin red, para poder
// probarla. El premio lo decide el SERVIDOR con elegirPremio; la ruleta
// del navegador solo aterriza donde se le dijo.

export type Premio = { id: string; texto: string; peso: number; sinPremio: boolean };
export type ConfigRuleta = { activa: boolean; premios: Premio[]; vigenciaDias: number; diasEntreGiros: number };

export const MAX_PREMIOS = 12;
export const DIAS_ENTRE_GIROS_DEFAULT = 30;
export const VIGENCIA_DEFAULT = 7;
const DIA_MS = 86_400_000;

type Ok<T> = { ok: true } & T;
type Falla = { ok: false; error: string };

const entero = (v: unknown) => (typeof v === 'number' || typeof v === 'string' ? Math.floor(Number(v)) : NaN);
const texto = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/**
 * Lo que guarda el dueño. También se usa al LEER el jsonb de la base:
 * un premio mal formado se descarta en vez de tumbar la página pública.
 */
export function limpiarPremios(raw: unknown): Premio[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((p: Record<string, unknown>, i) => ({
      id: typeof p?.id === 'string' && /^[a-z0-9]{1,12}$/.test(p.id) ? p.id : `p${i}`,
      texto: texto(p?.texto).slice(0, 60),
      peso: entero(p?.peso),
      sinPremio: p?.sinPremio === true,
    }))
    .filter((p) => p.texto && Number.isFinite(p.peso) && p.peso >= 1 && p.peso <= 100)
    .slice(0, MAX_PREMIOS);
}

export function validarConfig(raw: {
  activa: unknown;
  premios: unknown;
  vigenciaDias: unknown;
  diasEntreGiros: unknown;
}): Ok<{ config: ConfigRuleta }> | Falla {
  const premios = limpiarPremios(raw.premios);
  const enviados = Array.isArray(raw.premios) ? raw.premios.length : 0;
  if (enviados > MAX_PREMIOS) return { ok: false, error: `Máximo ${MAX_PREMIOS} opciones en la ruleta.` };
  if (premios.length !== enviados) return { ok: false, error: 'Cada opción necesita un texto y una probabilidad de 1 a 100.' };
  if (premios.length < 2) return { ok: false, error: 'Pon al menos 2 opciones para que la ruleta gire.' };
  if (!premios.some((p) => !p.sinPremio)) return { ok: false, error: 'Agrega al menos un premio de verdad.' };
  if (new Set(premios.map((p) => p.id)).size !== premios.length) return { ok: false, error: 'Hay opciones repetidas. Recarga la página.' };
  const vigenciaDias = entero(raw.vigenciaDias);
  const diasEntreGiros = entero(raw.diasEntreGiros);
  if (!(vigenciaDias >= 1 && vigenciaDias <= 90)) return { ok: false, error: 'La vigencia del código va de 1 a 90 días.' };
  if (!(diasEntreGiros >= 1 && diasEntreGiros <= 365)) return { ok: false, error: 'Los días entre giros van de 1 a 365.' };
  return { ok: true, config: { activa: raw.activa === true, premios, vigenciaDias, diasEntreGiros } };
}

/** Lo que manda el cliente desde /ruleta. El teléfono queda en 10 dígitos. */
export function validarGiro(body: Record<string, unknown>): Ok<{ nombre: string; telefono: string }> | Falla {
  const nombre = texto(body.nombre);
  if (nombre.length < 2 || nombre.length > 80) return { ok: false, error: 'Escribe tu nombre.' };
  let tel = typeof body.telefono === 'string' ? body.telefono.replace(/\D/g, '') : '';
  if (tel.length === 13 && tel.startsWith('521')) tel = tel.slice(3);
  else if (tel.length === 12 && tel.startsWith('52')) tel = tel.slice(2);
  if (!/^\d{10}$/.test(tel)) return { ok: false, error: 'Tu WhatsApp debe tener 10 dígitos.' };
  if (body.acepto !== true) return { ok: false, error: 'Acepta el aviso de privacidad para girar.' };
  return { ok: true, nombre, telefono: tel };
}

export const pesoTotal = (premios: Premio[]) => premios.reduce((s, p) => s + p.peso, 0);

/** `r` es un entero en [0, pesoTotal): quien llama usa crypto.randomInt. */
export function elegirPremio(premios: Premio[], r: number): Premio {
  let acumulado = 0;
  for (const p of premios) {
    acumulado += p.peso;
    if (r < acumulado) return p;
  }
  return premios[premios.length - 1];
}

/** Cuándo puede volver a girar ese teléfono; null = ya puede. */
export function proximoGiro(ultimo: string | Date | null | undefined, dias: number, ahora: Date = new Date()): Date | null {
  if (!ultimo) return null;
  const siguiente = new Date(new Date(ultimo).getTime() + dias * DIA_MS);
  return siguiente > ahora ? siguiente : null;
}

export const venceEl = (dias: number, ahora: Date = new Date()) => new Date(ahora.getTime() + dias * DIA_MS);

// Sin 0/O ni 1/I/L: se dicta en voz alta en la caja.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** `azar(n)` devuelve un entero en [0, n): crypto.randomInt en el servidor. */
export function nuevoCodigo(azar: (n: number) => number): string {
  return Array.from({ length: 6 }, () => ALFABETO[azar(ALFABETO.length)]).join('');
}

/** Lo que teclea el cajero al buscar: mayúsculas, solo letras y números. */
export const normalizarCodigo = (q: string | null | undefined) => (q ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

/**
 * Grados a los que gira la rueda (en sentido horario, puntero arriba) para
 * que la rebanada `indice` de `total` quede bajo el puntero. Suma 6 vueltas
 * a la posición `actual`; `jitter` (± menos de media rebanada) es estético.
 */
export function giroHacia(indice: number, total: number, actual: number, jitter = 0): number {
  const seg = 360 / total;
  const centro = indice * seg + seg / 2;
  return actual + 360 * 6 + ((((-centro - actual) % 360) + 360) % 360) + jitter;
}

/** Qué rebanada queda bajo el puntero con la rueda girada `grados`. */
export const rebanadaEn = (grados: number, total: number) => Math.floor((((-grados % 360) + 360) % 360) / (360 / total));
