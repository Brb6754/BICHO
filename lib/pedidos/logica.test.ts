import { describe, expect, it } from 'vitest';
import {
  ESTADOS,
  hayCupo,
  mensajePedido,
  puedeCambiar,
  siguientePaso,
  totalPedidoCents,
  validarPedidoPublico,
  validarVariantes,
} from './logica';

const V1 = '11111111-1111-4111-8111-111111111111';
const V2 = '22222222-2222-4222-8222-222222222222';
const base = {
  nombre: 'Ana',
  telefono: '618 123 4567',
  entrega: 'recoger',
  fecha: '2026-12-10',
  items: [{ variante_id: V1, cantidad: 2 }],
};
const ctx = { hoy: '2026-12-06', domicilio: false };

describe('validarPedidoPublico', () => {
  it('acepta un pedido mínimo', () => {
    const r = validarPedidoPublico(base, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.pedido).toMatchObject({ nombre: 'Ana', email: null, entrega: 'recoger', direccion: '' });
  });

  it('junta líneas repetidas y descarta precios del body', () => {
    const r = validarPedidoPublico(
      { ...base, items: [{ variante_id: V1, cantidad: 2, precio_cents: 1 }, { variante_id: V2, cantidad: 1 }, { variante_id: V1, cantidad: 3 }] },
      ctx
    );
    expect(r.ok && r.pedido.items).toEqual([
      { variante_id: V1, cantidad: 5 },
      { variante_id: V2, cantidad: 1 },
    ]);
  });

  it.each([
    [{ nombre: '' }, 'nombre'],
    [{ telefono: '123' }, 'teléfono'],
    [{ email: 'no-es-correo' }, 'correo'],
    [{ entrega: 'dron' }, 'recoges'],
    [{ entrega: 'domicilio', direccion: 'Calle 1' }, 'no hace envíos'],
    [{ fecha: '2026-12-05' }, 'de hoy en adelante'],
    [{ fecha: '2027-06-01' }, '90 días'],
    [{ fecha: 'mañana' }, 'fecha'],
    [{ items: [] }, 'vacío'],
    [{ items: [{ variante_id: 'x', cantidad: 1 }] }, 'productos'],
    [{ items: [{ variante_id: V1, cantidad: 1.5 }] }, 'productos'],
    [{ items: [{ variante_id: V1, cantidad: 0 }] }, 'productos'],
    [{ items: [{ variante_id: V1, cantidad: 60 }, { variante_id: V1, cantidad: 60 }] }, 'Máximo 99'],
    [{ notas: 'x'.repeat(501) }, 'notas'],
  ])('rechaza %j', (cambio, texto) => {
    const r = validarPedidoPublico({ ...base, ...cambio }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(texto);
  });

  it('domicilio exige dirección cuando el negocio lo acepta', () => {
    const conDomicilio = { ...ctx, domicilio: true };
    expect(validarPedidoPublico({ ...base, entrega: 'domicilio' }, conDomicilio).ok).toBe(false);
    const r = validarPedidoPublico({ ...base, entrega: 'domicilio', direccion: ' Juárez 10 ' }, conDomicilio);
    expect(r.ok && r.pedido.direccion).toBe('Juárez 10');
  });

  it('acepta hoy mismo', () => {
    expect(validarPedidoPublico({ ...base, fecha: '2026-12-06' }, ctx).ok).toBe(true);
  });
});

describe('transiciones', () => {
  it('sigue nuevo → confirmado → listo → entregado', () => {
    expect(siguientePaso('nuevo')).toBe('confirmado');
    expect(siguientePaso('confirmado')).toBe('listo');
    expect(siguientePaso('listo')).toBe('entregado');
    expect(siguientePaso('entregado')).toBeNull();
    expect(siguientePaso('cancelado')).toBeNull();
  });

  it('cancelar solo antes de entregar; nada sale de los estados finales', () => {
    for (const e of ['nuevo', 'confirmado', 'listo'] as const) expect(puedeCambiar(e, 'cancelado')).toBe(true);
    for (const a of ESTADOS) {
      expect(puedeCambiar('entregado', a)).toBe(false);
      expect(puedeCambiar('cancelado', a)).toBe(false);
    }
    expect(puedeCambiar('nuevo', 'listo')).toBe(false);
    expect(puedeCambiar('listo', 'confirmado')).toBe(false);
  });
});

describe('cupo y totales', () => {
  it('cupo null = sin límite', () => {
    expect(hayCupo(500, null)).toBe(true);
    expect(hayCupo(4, 5)).toBe(true);
    expect(hayCupo(5, 5)).toBe(false);
  });

  it('suma en centavos enteros', () => {
    expect(totalPedidoCents([{ cantidad: 3, precioCents: 1050 }, { cantidad: 1, precioCents: 99 }])).toBe(3249);
    expect(totalPedidoCents([])).toBe(0);
  });
});

describe('mensajePedido', () => {
  it('traduce stock, cupo y desconocidos', () => {
    expect(mensajePedido('pedidos: sin stock (Pastel · Grande|2)')).toBe('De Pastel · Grande solo quedan 2.');
    expect(mensajePedido('pedidos: sin stock (Galletas|0)')).toBe('Ya no hay Galletas.');
    expect(mensajePedido('pedidos: sin cupo')).toContain('cupo');
    expect(mensajePedido('boom')).toContain('No se pudo guardar');
  });
});

describe('validarVariantes', () => {
  it('una sola opción puede ir sin nombre; stock vacío = sin control', () => {
    const r = validarVariantes([{ nombre: '', precio: '$1,250.50', stock: '' }]);
    expect(r.ok && r.variantes).toEqual([{ id: undefined, nombre: '', precioCents: 125050, stock: null, stockOriginal: undefined }]);
  });

  it.each([
    [[], 'al menos'],
    [[{ nombre: 'Chica', precio: '100', stock: '' }, { nombre: '', precio: '120', stock: '' }], 'nombre a cada'],
    [[{ nombre: 'Chica', precio: '100', stock: '' }, { nombre: 'chica', precio: '120', stock: '' }], 'repetida'],
    [[{ nombre: '', precio: 'gratis', stock: '' }], 'precio'],
    [[{ nombre: '', precio: '100', stock: '2.5' }], 'entero'],
    [[{ nombre: '', precio: '100', stock: '-1' }], 'entero'],
  ])('rechaza %j', (raw, texto) => {
    const r = validarVariantes(raw);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(texto);
  });
});
