import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALTO, ANCHO, disposicion, leerSellos, urlLogo, urlSellos } from './imagenes';

const { logo } = vi.hoisted(() => ({ logo: { url: null as string | null } }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { logo_url: logo.url }, error: null }) }) }) }),
  }),
}));

describe('imágenes del pase', () => {
  it('acota los parámetros de la ruta pública', () => {
    const leer = (q: string) => leerSellos(new URLSearchParams(q));
    expect(leer('n=4&de=6&fondo=4a2318&acento=B5603A')).toEqual({ n: 4, de: 6, fondo: '#4A2318', acento: '#B5603A' });
    expect(leer('n=99&de=9999')).toMatchObject({ n: 30, de: 30 });
    expect(leer('n=-5&de=0')).toMatchObject({ n: 0, de: 2 });
    expect(leer('n=x&de=&fondo=url(http://a)&acento=rojo')).toEqual({ n: 0, de: 6, fondo: '#1A1A1A', acento: '#FFFFFF' });
  });

  it('lo que arma urlSellos lo lee leerSellos igual', () => {
    const url = new URL(urlSellos({ sellos: 3, requeridos: 10, color: '#4A2318', acento: '#C0714B' }));
    expect(leerSellos(url.searchParams)).toEqual({ n: 3, de: 10, fondo: '#4A2318', acento: '#C0714B' });
  });

  it('el logo es una URL absoluta que cambia con la versión', () => {
    expect(urlLogo('casa-luma', 'abc')).toMatch(/^https?:\/\/[^/]+\/api\/wallet\/logo\?n=casa-luma&v=abc$/);
    expect(urlLogo('casa-luma', 'abc')).not.toBe(urlLogo('casa-luma', 'def'));
  });

  it('de 2 a 30 sellos: todos dentro de la imagen y sin encimarse', () => {
    for (let de = 2; de <= 30; de++) {
      const c = disposicion(de);
      expect(c).toHaveLength(de);
      for (const [i, a] of c.entries()) {
        expect(Math.min(a.x, ANCHO - a.x, a.y, ALTO - a.y)).toBeGreaterThanOrEqual(a.r + 60);
        for (const b of c.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r * 2);
      }
    }
  });
});

describe('/api/wallet/logo', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('no descarga de hosts ajenos: redirige al original', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { GET } = await import('@/app/api/wallet/logo/route');
    for (const url of ['https://otro.com/logo.png', '//otro.com/logo.png', '/\\otro.com/logo.png', 'http://169.254.169.254/x']) {
      logo.url = url;
      const r = await GET(new Request('https://bichomx.com/api/wallet/logo?n=luna'));
      expect(r.status).toBe(307);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
