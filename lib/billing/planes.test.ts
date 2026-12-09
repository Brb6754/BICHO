import { describe, expect, it } from 'vitest';
import {
  CUPO_FUNDADOR,
  PLANES,
  banderasDelPlan,
  congelaFundador,
  mensajeTope,
  moduloIncluido,
  planDe,
  planBase,
  planMinimoPara,
  precioCheckout,
  precioMensual,
} from './planes';

describe('planes', () => {
  it('precios de lista', () => {
    expect([PLANES.esencial.precio, PLANES.emprendedor.precio, PLANES.negocio.precio, PLANES.pro.precio]).toEqual([299, 399, 499, 799]);
  });

  it('planDe: lo desconocido (standard de db/006) es null', () => {
    expect(planDe('pro')).toBe('pro');
    expect(planDe('standard')).toBeNull();
    expect(planDe(undefined)).toBeNull();
    expect(planDe('toString')).toBeNull();
  });

  it('cada plan incluye al anterior; resico gratis en todos', () => {
    expect(moduloIncluido('esencial', 'reservas')).toBe(true);
    expect(moduloIncluido('esencial', 'resico')).toBe(true);
    expect(moduloIncluido('esencial', 'caja')).toBe(false);
    expect(moduloIncluido('negocio', 'caja')).toBe(true);
    expect(moduloIncluido('negocio', 'copiloto')).toBe(false);
    expect(moduloIncluido('pro', 'facturacion')).toBe(true);
    expect(moduloIncluido('pro', 'inventario')).toBe(true);
  });

  it('sin plan nuevo nada se bloquea; posts no depende del plan', () => {
    expect(moduloIncluido(null, 'copiloto')).toBe(true);
    expect(moduloIncluido('esencial', 'posts')).toBe(true);
  });

  it('planMinimoPara da el texto "incluido en <Plan>"', () => {
    expect(planMinimoPara('lealtad')).toBe('negocio');
    expect(planMinimoPara('cotizaciones')).toBe('emprendedor');
    expect(planMinimoPara('pedidos')).toBe('emprendedor');
    expect(planMinimoPara('facturacion')).toBe('pro');
    expect(planMinimoPara('reservas')).toBe('esencial');
  });

  it('banderasDelPlan prende lo incluido y apaga lo demás, sin tocar posts', () => {
    const b = banderasDelPlan('negocio');
    expect(b.caja_enabled).toBe(true);
    expect(b.resico_enabled).toBe(true);
    expect(b.quotes_enabled).toBe(false);
    expect(b.copiloto_enabled).toBe(false);
    expect('posts_enabled' in b).toBe(false);
  });
});

describe('Emprendedor', () => {
  it('trae citas o pedidos, caja, cotizaciones, Copiloto y RESICO; no inventario, comisiones ni lealtad', () => {
    for (const m of ['reservas', 'pedidos', 'caja', 'cotizaciones', 'copiloto', 'resico'] as const) {
      expect(moduloIncluido('emprendedor', m)).toBe(true);
    }
    for (const m of ['inventario', 'comisiones', 'lealtad', 'regresan', 'facturacion', 'boost'] as const) {
      expect(moduloIncluido('emprendedor', m)).toBe(false);
    }
    expect(banderasDelPlan('emprendedor').pedidos_enabled).toBe(true);
    expect(banderasDelPlan('emprendedor').inventario_enabled).toBe(false);
  });

  it('pedidos en Emprendedor, Negocio y Pro; Esencial no', () => {
    expect(moduloIncluido('esencial', 'pedidos')).toBe(false);
    expect(moduloIncluido('negocio', 'pedidos')).toBe(true);
    expect(moduloIncluido('pro', 'pedidos')).toBe(true);
  });

  it('cambiar de plan prende pedidos solo en Emprendedor; en Negocio/Pro no lo toca; en Esencial lo apaga', () => {
    expect('pedidos_enabled' in banderasDelPlan('negocio')).toBe(false);
    expect('pedidos_enabled' in banderasDelPlan('pro')).toBe(false);
    expect(banderasDelPlan('esencial').pedidos_enabled).toBe(false);
  });

  it('planBase: "Todo lo de X" solo cuando X está completo dentro', () => {
    expect(planBase('esencial')).toBeNull();
    expect(planBase('emprendedor')).toBe('esencial');
    expect(planBase('negocio')).toBe('esencial');
    expect(planBase('pro')).toBe('negocio');
  });
});

describe('precio fundador', () => {
  it('precioMensual: fundador solo aplica a Negocio', () => {
    expect(precioMensual('negocio', 299)).toBe(299);
    expect(precioMensual('pro', 299)).toBe(799);
    expect(precioMensual(null)).toBe(299);
  });

  it('checkout de Negocio ofrece $299 mientras haya cupo', () => {
    expect(precioCheckout('negocio', null, 0)).toEqual({ monto: 299, fundador: true });
    expect(precioCheckout('negocio', null, CUPO_FUNDADOR - 1)).toEqual({ monto: 299, fundador: true });
    expect(precioCheckout('negocio', null, CUPO_FUNDADOR)).toEqual({ monto: 499, fundador: false });
    expect(precioCheckout('negocio', 299, CUPO_FUNDADOR)).toEqual({ monto: 299, fundador: true });
    expect(precioCheckout('pro', null, 0)).toEqual({ monto: 799, fundador: false });
  });

  it('congelaFundador solo con cobro de $299 en Negocio y cupo libre', () => {
    expect(congelaFundador('negocio', null, 299, 5)).toBe(true);
    expect(congelaFundador('negocio', null, 499, 5)).toBe(false);
    expect(congelaFundador('negocio', 299, 299, 5)).toBe(false);
    expect(congelaFundador('esencial', null, 299, 5)).toBe(false);
    expect(congelaFundador('negocio', null, 299, CUPO_FUNDADOR)).toBe(false);
    expect(congelaFundador('negocio', null, null, 0)).toBe(false);
  });
});

describe('topes', () => {
  it('mensaje amable solo al llegar al tope', () => {
    expect(mensajeTope(499, 500, 'copiloto')).toBeNull();
    expect(mensajeTope(500, 500, 'copiloto')).toMatch(/500 preguntas/);
    expect(mensajeTope(100, 100, 'timbres')).toMatch(/100 facturas/);
  });
});

describe('Ruleta de premios (db/065)', () => {
  it('viene en todos los planes desde Esencial y el cambio de plan la deja prendida', () => {
    for (const p of ['esencial', 'emprendedor', 'negocio', 'pro'] as const) {
      expect(moduloIncluido(p, 'ruleta')).toBe(true);
      expect(banderasDelPlan(p).ruleta_enabled).toBe(true);
    }
    expect(planMinimoPara('ruleta')).toBe('esencial');
  });
});

describe('Menú con QR (db/066)', () => {
  it('mismos planes que pedidos: Emprendedor, Negocio y Pro; Esencial no', () => {
    for (const p of ['emprendedor', 'negocio', 'pro'] as const) expect(moduloIncluido(p, 'menu')).toBe(true);
    expect(moduloIncluido('esencial', 'menu')).toBe(false);
    expect(planMinimoPara('menu')).toBe('emprendedor');
  });

  it('el cambio de plan nunca lo prende solo; bajar a Esencial lo apaga', () => {
    for (const p of ['emprendedor', 'negocio', 'pro'] as const) expect('menu_enabled' in banderasDelPlan(p)).toBe(false);
    expect(banderasDelPlan('esencial').menu_enabled).toBe(false);
  });
});
