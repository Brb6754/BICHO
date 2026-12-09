import { describe, expect, it } from 'vitest';
import { elegirPremio, erroresGiro, etiquetaRebanada, giroHacia, limpiarPremios, rebanadaEn, normalizarCodigo, nuevoCodigo, pesoTotal, proximoGiro, validarConfig, validarGiro, type Premio } from './logica';

const P: Premio[] = [
  { id: 'a', texto: 'Café gratis', peso: 10, sinPremio: false },
  { id: 'b', texto: '10% de descuento', peso: 30, sinPremio: false },
  { id: 'c', texto: 'Sigue participando', peso: 60, sinPremio: true },
];

describe('elegirPremio', () => {
  it('reparte el rango por peso, sin huecos ni encimes', () => {
    expect(pesoTotal(P)).toBe(100);
    expect(elegirPremio(P, 0).id).toBe('a');
    expect(elegirPremio(P, 9).id).toBe('a');
    expect(elegirPremio(P, 10).id).toBe('b');
    expect(elegirPremio(P, 39).id).toBe('b');
    expect(elegirPremio(P, 40).id).toBe('c');
    expect(elegirPremio(P, 99).id).toBe('c');
  });

  it('cada premio sale exactamente su peso de veces en el rango completo', () => {
    const cuenta: Record<string, number> = {};
    for (let r = 0; r < pesoTotal(P); r++) cuenta[elegirPremio(P, r).id] = (cuenta[elegirPremio(P, r).id] ?? 0) + 1;
    expect(cuenta).toEqual({ a: 10, b: 30, c: 60 });
  });
});

describe('proximoGiro', () => {
  const ahora = new Date('2026-12-08T18:00:00Z');
  it('sin giro previo, puede girar', () => expect(proximoGiro(null, 30, ahora)).toBeNull());
  it('dentro de la ventana, devuelve cuándo', () => {
    expect(proximoGiro('2026-12-01T18:00:00Z', 30, ahora)?.toISOString()).toBe('2026-12-31T18:00:00.000Z');
  });
  it('pasada la ventana (justo en el límite incluido), puede girar', () => {
    expect(proximoGiro('2026-11-08T18:00:00Z', 30, ahora)).toBeNull();
    expect(proximoGiro('2026-10-01T00:00:00Z', 30, ahora)).toBeNull();
  });
});

describe('validarGiro', () => {
  const ok = { nombre: '  Ana   López ', telefono: '618 123 4567', acepto: true };
  it('limpia nombre y deja el teléfono en 10 dígitos', () => {
    expect(validarGiro(ok)).toEqual({ ok: true, nombre: 'Ana López', telefono: '6181234567' });
    expect(validarGiro({ ...ok, telefono: '+52 618-123-4567' })).toMatchObject({ telefono: '6181234567' });
    expect(validarGiro({ ...ok, telefono: '5216181234567' })).toMatchObject({ telefono: '6181234567' });
  });
  it('rechaza lo que no sirve', () => {
    expect(validarGiro({ ...ok, telefono: '12345' }).ok).toBe(false);
    expect(validarGiro({ ...ok, telefono: 6181234567 }).ok).toBe(false);
    expect(validarGiro({ ...ok, nombre: 'A' }).ok).toBe(false);
    expect(validarGiro({ ...ok, nombre: 'x'.repeat(81) }).ok).toBe(false);
    expect(validarGiro({ ...ok, acepto: 'true' }).ok).toBe(false);
    expect(validarGiro({ ...ok, acepto: undefined }).ok).toBe(false);
  });
});

describe('validarConfig', () => {
  const base = { activa: true, premios: P, vigenciaDias: 7, diasEntreGiros: 30 };
  it('acepta una ruleta sana', () => expect(validarConfig(base).ok).toBe(true));
  it('exige 2 opciones y al menos un premio real', () => {
    expect(validarConfig({ ...base, premios: [P[0]] }).ok).toBe(false);
    expect(validarConfig({ ...base, premios: [P[2], { ...P[2], id: 'd' }] }).ok).toBe(false);
  });
  it('rechaza pesos fuera de 1–100, textos vacíos, ids repetidos y rangos de días malos', () => {
    expect(validarConfig({ ...base, premios: [{ ...P[0], peso: 0 }, P[1]] }).ok).toBe(false);
    expect(validarConfig({ ...base, premios: [{ ...P[0], peso: 101 }, P[1]] }).ok).toBe(false);
    expect(validarConfig({ ...base, premios: [{ ...P[0], texto: '  ' }, P[1]] }).ok).toBe(false);
    expect(validarConfig({ ...base, premios: [P[0], { ...P[1], id: 'a' }] }).ok).toBe(false);
    expect(validarConfig({ ...base, vigenciaDias: 0 }).ok).toBe(false);
    expect(validarConfig({ ...base, diasEntreGiros: 366 }).ok).toBe(false);
    expect(validarConfig({ ...base, premios: Array.from({ length: 13 }, (_, i) => ({ ...P[0], id: `x${i}` })) }).ok).toBe(false);
  });
  it('activa solo con true literal', () => {
    const r = validarConfig({ ...base, activa: 'si' });
    expect(r.ok && r.config.activa).toBe(false);
  });
});

describe('limpiarPremios (lectura del jsonb)', () => {
  it('descarta basura sin tirar lo bueno', () => {
    expect(limpiarPremios(null)).toEqual([]);
    expect(limpiarPremios([P[0], { texto: '', peso: 5 }, 'x', { texto: 'Postre', peso: '20' }])).toEqual([
      P[0],
      { id: 'p3', texto: 'Postre', peso: 20, sinPremio: false },
    ]);
  });
});

describe('códigos', () => {
  it('6 caracteres sin letras confundibles', () => {
    let i = 0;
    const c = nuevoCodigo((n) => i++ % n);
    expect(c).toMatch(/^[A-Z2-9]{6}$/);
    expect(c).not.toMatch(/[01OIL]/);
  });
  it('normalizarCodigo acepta lo que teclea el cajero', () => {
    expect(normalizarCodigo(' ab-3k 9x ')).toBe('AB3K9X');
    expect(normalizarCodigo(null)).toBe('');
  });
});

describe('giroHacia (la animación aterriza donde dijo el servidor)', () => {
  it('cualquier rebanada, desde cualquier posición, con jitter, cae bajo el puntero', () => {
    for (const total of [2, 3, 6, 7, 12]) {
      const seg = 360 / total;
      for (let i = 0; i < total; i++) {
        for (const actual of [0, 123.4, 2170.9]) {
          for (const j of [-0.3, 0, 0.3]) {
            const g = giroHacia(i, total, actual, j * seg);
            expect(rebanadaEn(g, total)).toBe(i);
            expect(g - actual).toBeGreaterThanOrEqual(360 * 6 - seg);
          }
        }
      }
    }
  });
});

describe('erroresGiro (mensajes del formulario)', () => {
  it('marca cada campo que falta y nada si está completo', () => {
    expect(erroresGiro({ nombre: ' ', telefono: '', acepto: false })).toEqual({
      nombre: 'Falta tu nombre.',
      telefono: 'Falta tu WhatsApp.',
      acepto: 'Acepta el aviso para participar.',
    });
    expect(erroresGiro({ nombre: 'A', telefono: '618 123', acepto: true })).toEqual({
      nombre: 'Tu nombre es muy corto.',
      telefono: 'Tu WhatsApp debe tener 10 dígitos.',
    });
    expect(erroresGiro({ nombre: 'Ana', telefono: '+52 1 618 123 4567', acepto: true })).toEqual({});
  });
});

describe('etiquetaRebanada (el texto cabe en la rebanada)', () => {
  it('corto: una línea a tamaño completo', () => {
    expect(etiquetaRebanada('Café gratis', 12)).toEqual({ lineas: ['Café gratis'], tam: 7.5 });
  });
  it('lo que antes se cortaba ahora cabe completo en 2 líneas', () => {
    for (const total of [2, 6, 8, 12]) {
      const { lineas } = etiquetaRebanada('Diseño de ceja gratis', total);
      expect(lineas.length).toBeLessThanOrEqual(2);
      expect(lineas.join(' ')).toBe('Diseño de ceja gratis');
    }
  });
  it('solo recorta textos que de verdad no caben (60 letras en 12 rebanadas)', () => {
    const { lineas, tam } = etiquetaRebanada('Corte de cabello y barba con tratamiento facial de regalo hoy', 12);
    expect(lineas).toHaveLength(2);
    expect(lineas[1].endsWith('…')).toBe(true);
    expect(tam).toBe(6);
  });
});
