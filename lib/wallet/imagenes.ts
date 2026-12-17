import { SITE_URL } from '@/lib/seo/sitio';

// Las imágenes del pase: sus URLs (absolutas, Google las descarga) y la
// geometría de los sellos. Puro y sin node:*, porque lo importa la ruta
// edge que dibuja el PNG (app/api/wallet/sellos).

const HEX = /^#?([0-9a-fA-F]{6})$/;
const hex = (v: string | null | undefined, respaldo: string) => HEX.exec(v ?? '')?.[1].toUpperCase() ?? respaldo;

/** El fondo del pase. La imagen de sellos se pinta con este mismo color para que no se note el borde. */
export const fondoPase = (color: string) => `#${hex(color, '1A1A1A')}`;

export type Sellos = { n: number; de: number; fondo: string; acento: string };

/** Ruta pública: todo lo que llega en la URL se acota aquí. */
export function leerSellos(q: URLSearchParams): Sellos {
  const entero = (k: string, respaldo: number) => {
    const v = parseInt(q.get(k) ?? '', 10);
    return Number.isNaN(v) ? respaldo : v;
  };
  const de = Math.min(30, Math.max(2, entero('de', 6)));
  return {
    n: Math.min(de, Math.max(0, entero('n', 0))),
    de,
    fondo: fondoPase(q.get('fondo') ?? ''),
    acento: `#${hex(q.get('acento'), 'FFFFFF')}`,
  };
}

/** Sin token ni id: solo lo que se dibuja. Cambian los sellos → cambia la URL → Google baja la nueva. */
export function urlSellos(p: { sellos: number; requeridos: number; color: string; acento: string }): string {
  const q = new URLSearchParams({
    n: String(p.sellos),
    de: String(p.requeridos),
    fondo: fondoPase(p.color).slice(1),
    acento: hex(p.acento, 'FFFFFF'),
  });
  return `${SITE_URL}/api/wallet/sellos?${q}`;
}

export const urlLogo = (slug: string, version: string) =>
  `${SITE_URL}/api/wallet/logo?${new URLSearchParams({ n: slug, v: version })}`;

// Medida recomendada hoy por Google (brand guidelines de Loyalty, dic 2026):
// 1032x812, y pide evitar rectángulos delgados. La geometría se adapta sola
// si se cambia el alto.
export const ANCHO = 1032;
export const ALTO = 812;
const MARGEN = 64; // ~20 dp, el aire que pide la guía
const DIAMETRO_MAX = 300;
const PASO = 1.2; // distancia entre centros, en diámetros

export type Circulo = { x: number; y: number; r: number };

/** Los centros de `de` sellos: las filas que den el círculo más grande, con preferencia por las filas parejas (10 = 5+5, no 4+3+3). */
export function disposicion(de: number, ancho = ANCHO, alto = ALTO): Circulo[] {
  // k círculos a lo largo ocupan k*PASO - (PASO - 1) diámetros.
  const cabe = (largo: number, k: number) => (largo - 2 * MARGEN) / (k * PASO - (PASO - 1));
  let filas = 1;
  let d = 0;
  let mejor = 0;
  for (let f = 1; f <= de; f++) {
    const posible = Math.min(DIAMETRO_MAX, cabe(ancho, Math.ceil(de / f)), cabe(alto, f));
    const puntos = posible * (de % f === 0 ? 1.3 : 1);
    if (puntos > mejor) [filas, d, mejor] = [f, posible, puntos];
  }
  const paso = d * PASO;
  return Array.from({ length: filas }, (_, f) => {
    const enFila = Math.floor(de / filas) + (f < de % filas ? 1 : 0);
    return Array.from({ length: enFila }, (_, c) => ({
      x: ancho / 2 + (c - (enFila - 1) / 2) * paso,
      y: alto / 2 + (f - (filas - 1) / 2) * paso,
      r: d / 2,
    }));
  }).flat();
}
