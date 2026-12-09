import { describe, expect, it } from 'vitest';
import { agruparPorCategoria, menuActivo, normalizarCategoria, parseMesa, parseMesas } from './logica';
import { qrPath } from './qr';

describe('parseMesa (?mesa=)', () => {
  it('acepta un número de mesa limpio', () => {
    expect(parseMesa('5')).toBe(5);
    expect(parseMesa(' 12 ')).toBe(12);
    expect(parseMesa('999')).toBe(999);
  });

  it('lo demás no enseña nada', () => {
    for (const raw of [undefined, '', '0', '-3', '5a', '1.5', '1000', 'mesa5', '<b>']) expect(parseMesa(raw)).toBeNull();
    expect(parseMesa(['5', '6'])).toBeNull();
  });
});

describe('parseMesas (panel)', () => {
  it('vacío = 0; de 0 a 200', () => {
    expect(parseMesas('')).toEqual({ ok: true, mesas: 0 });
    expect(parseMesas('12')).toEqual({ ok: true, mesas: 12 });
    expect(parseMesas('201').ok).toBe(false);
    expect(parseMesas('3.5').ok).toBe(false);
  });
});

describe('menuActivo', () => {
  const base = { menu_enabled: true, pedidos_enabled: true, plan: 'emprendedor' };
  it('prendido, con pedidos y en un plan que lo incluye', () => {
    expect(menuActivo(base)).toBe(true);
    expect(menuActivo({ ...base, plan: 'pro' })).toBe(true);
    // Negocio de antes de los planes: nada se bloquea.
    expect(menuActivo({ ...base, plan: 'standard' })).toBe(true);
  });

  it('apagado, sin pedidos (su catálogo), en Esencial o sin migración: no', () => {
    expect(menuActivo({ ...base, menu_enabled: false })).toBe(false);
    expect(menuActivo({ ...base, pedidos_enabled: false })).toBe(false);
    expect(menuActivo({ ...base, plan: 'esencial' })).toBe(false);
    expect(menuActivo({ pedidos_enabled: true, plan: 'pro' })).toBe(false);
    expect(menuActivo(null)).toBe(false);
  });
});

describe('agruparPorCategoria', () => {
  const p = (nombre: string, categoria: string, creado: string) => ({ nombre, categoria, creado });

  it('secciones en el orden de su primer producto creado; productos en su orden', () => {
    const secciones = agruparPorCategoria([
      p('Agua fresca', 'Bebidas', '2026-01-02'),
      p('Café', 'Bebidas', '2026-01-03'),
      p('Chilaquiles', 'Desayunos', '2026-01-01'),
      p('Flan', 'Postres', '2026-01-05'),
    ]);
    expect(secciones.map((s) => s.categoria)).toEqual(['Desayunos', 'Bebidas', 'Postres']);
    expect(secciones[1].productos.map((x) => x.nombre)).toEqual(['Agua fresca', 'Café']);
  });

  it('mayúsculas y espacios no parten una sección; lo sin sección va al final', () => {
    const secciones = agruparPorCategoria([
      p('Popote', '', '2026-01-01'),
      p('Café', 'Bebidas', '2026-01-02'),
      p('Té', '  bebidas ', '2026-01-03'),
    ]);
    expect(secciones.map((s) => [s.categoria, s.productos.length])).toEqual([
      ['Bebidas', 2],
      ['', 1],
    ]);
  });

  it('sin secciones: un solo grupo sin nombre', () => {
    expect(agruparPorCategoria([p('A', '', '1'), p('B', '', '2')])).toEqual([{ categoria: '', productos: [p('A', '', '1'), p('B', '', '2')] }]);
    expect(agruparPorCategoria([])).toEqual([]);
  });

  it('normalizarCategoria recorta y aguanta basura', () => {
    expect(normalizarCategoria('  Platos   fuertes ')).toBe('Platos fuertes');
    expect(normalizarCategoria(null)).toBe('');
    expect(normalizarCategoria('x'.repeat(60))).toHaveLength(40);
  });
});

describe('qrPath', () => {
  it('da un QR cuadrado y estable para la misma URL', () => {
    const a = qrPath('https://cafe.bichomx.com/menu?mesa=5');
    expect(a.n).toBeGreaterThanOrEqual(21);
    expect((a.n - 17) % 4).toBe(0); // tamaños válidos de QR: 21, 25, 29…
    expect(a.d.startsWith('M0 0h1v1h-1z')).toBe(true); // esquina del patrón de posición
    expect(qrPath('https://cafe.bichomx.com/menu?mesa=5')).toEqual(a);
    expect(qrPath('https://cafe.bichomx.com/menu?mesa=6').d).not.toBe(a.d);
  });
});
