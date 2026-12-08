import { describe, expect, it } from 'vitest';
import { waGuardarHref } from './phone';

describe('waGuardarHref', () => {
  it('normaliza 10 dígitos mexicanos a 52 + 10', () => {
    expect(waGuardarHref('618 123 4567', 'hola')).toBe('https://wa.me/526181234567?text=hola');
    expect(waGuardarHref('+52 1 618 123 4567', 'hola')).toBe('https://wa.me/526181234567?text=hola');
  });

  it('sin teléfono usable cae a wa.me sin número', () => {
    expect(waGuardarHref('123', 'x')).toBe('https://wa.me/?text=x');
    expect(waGuardarHref(null, 'x')).toBe('https://wa.me/?text=x');
  });

  it('codifica saltos de línea, acentos y símbolos', () => {
    const href = waGuardarHref('6181234567', 'Mi cita en Peña & Co\nCambiar: https://a.b/c?d=1');
    expect(href).toBe(
      'https://wa.me/526181234567?text=Mi%20cita%20en%20Pe%C3%B1a%20%26%20Co%0ACambiar%3A%20https%3A%2F%2Fa.b%2Fc%3Fd%3D1'
    );
  });
});
