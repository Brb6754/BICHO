import { createVerify, generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actualizarClaseGoogle, actualizarObjetoGoogle, saveJwt, type GoogleWalletConfig } from './google';
import type { Pase } from './pase';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const cfg: GoogleWalletConfig = {
  issuerId: '3388000000012345678',
  email: 'wallet@proyecto.iam.gserviceaccount.com',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

const pase = (tenantId: string, cardId: string, extra: Partial<Pase> = {}): Pase => ({
  tenantId,
  cardId,
  negocio: 'Salón Luna',
  logoUrl: 'https://bichomx.com/logo.png',
  color: '#7C3AED',
  acento: '#22D3EE',
  nombre: 'María',
  sellos: 4,
  requeridos: 6,
  completa: false,
  premio: 'Tu siguiente visita gratis',
  regla: 'Junta 6 sellos: tu siguiente visita gratis.',
  urlTarjeta: `https://bichomx.com/t/luna/tarjeta/${'a'.repeat(32)}`,
  ...extra,
});

function decodificar(jwt: string) {
  const [h, p, firma] = jwt.split('.');
  const ok = createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, firma, 'base64url');
  return { ok, header: JSON.parse(Buffer.from(h, 'base64url').toString()), claims: JSON.parse(Buffer.from(p, 'base64url').toString()) };
}

describe('saveJwt (Google Wallet)', () => {
  it('es un JWT RS256 de "savetowallet" firmado por la service account', () => {
    const { ok, header, claims } = decodificar(saveJwt(cfg, pase('t-1', 'c-1'), new Date('2026-12-01T00:00:00Z')));
    expect(ok).toBe(true);
    expect(header).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(claims).toMatchObject({ iss: cfg.email, aud: 'google', typ: 'savetowallet', iat: 1796083200 });
  });

  it('una clase por negocio y un objeto por tarjeta, ligados entre sí', () => {
    const { claims } = decodificar(saveJwt(cfg, pase('t-1', 'c-1')));
    const [clase] = claims.payload.loyaltyClasses;
    const [objeto] = claims.payload.loyaltyObjects;
    expect(clase.id).toBe(`${cfg.issuerId}.bicho-negocio-t-1`);
    expect(clase).toMatchObject({ issuerName: 'Salón Luna', hexBackgroundColor: '#7C3AED', reviewStatus: 'UNDER_REVIEW' });
    expect(objeto).toMatchObject({ id: `${cfg.issuerId}.bicho-tarjeta-c-1`, classId: clase.id, state: 'ACTIVE', accountName: 'María' });
    expect(objeto.loyaltyPoints.balance.string).toBe('4 de 6');
  });

  it('no mezcla negocios: cada tarjeta cuelga de la clase de SU tenant', () => {
    const a = decodificar(saveJwt(cfg, pase('tenant-a', 'card-a'))).claims.payload;
    const b = decodificar(saveJwt(cfg, pase('tenant-b', 'card-b'))).claims.payload;
    expect(a.loyaltyClasses[0].id).not.toBe(b.loyaltyClasses[0].id);
    expect(a.loyaltyObjects[0].classId).toBe(a.loyaltyClasses[0].id);
    expect(b.loyaltyObjects[0].classId).toBe(b.loyaltyClasses[0].id);
    expect(JSON.stringify(a)).not.toContain('tenant-b');
    expect(JSON.stringify(b)).not.toContain('tenant-a');
  });

  it('el token del link no se usa como id (el JWT se puede leer)', () => {
    const { claims } = decodificar(saveJwt(cfg, pase('t-1', 'c-1')));
    expect(claims.payload.loyaltyObjects[0].id).not.toContain('a'.repeat(32));
  });

  it('color inválido cae a uno neutro; tarjeta completa avisa el premio', () => {
    const { claims } = decodificar(saveJwt(cfg, pase('t-1', 'c-1', { color: 'rojo', sellos: 6, completa: true })));
    expect(claims.payload.loyaltyClasses[0].hexBackgroundColor).toBe('#1A1A1A');
    expect(claims.payload.loyaltyObjects[0].textModulesData[0].header).toBe('Tarjeta completa');
  });
});

describe('imágenes y PATCH', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('el objeto lleva el banner de sellos: URL absoluta, sin token, que cambia con cada sello', () => {
    const hero = (p: Pase) => decodificar(saveJwt(cfg, p)).claims.payload.loyaltyObjects[0].heroImage;
    const cuatro = hero(pase('t-1', 'c-1'));
    expect(cuatro.sourceUri.uri).toMatch(/^https?:\/\/[^/]+\/api\/wallet\/sellos\?n=4&de=6&fondo=7C3AED&acento=22D3EE$/);
    expect(cuatro.contentDescription.defaultValue).toEqual({ language: 'es-419', value: '4 de 6 sellos' });
    expect(hero(pase('t-1', 'c-1', { sellos: 5 })).sourceUri.uri).not.toBe(cuatro.sourceUri.uri);
  });

  it('el PATCH de sellos manda el banner nuevo y el de la clase manda logo, nombre y color; 404 no truena', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      void init;
      return url.includes('oauth2') ? Response.json({ access_token: 'x', expires_in: 3600 }) : new Response('', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await actualizarObjetoGoogle(cfg, pase('t-1', 'c-1', { sellos: 5 }));
    await actualizarClaseGoogle(cfg, pase('t-1', 'c-1'));
    const patches = fetchMock.mock.calls.filter(([, i]) => i?.method === 'PATCH').map(([url, i]) => ({ url, cuerpo: JSON.parse(String(i?.body)) }));
    expect(patches.map((p) => p.url.split('/v1/')[1])).toEqual([
      `loyaltyObject/${cfg.issuerId}.bicho-tarjeta-c-1`,
      `loyaltyClass/${cfg.issuerId}.bicho-negocio-t-1`,
    ]);
    expect(patches[0].cuerpo.heroImage.sourceUri.uri).toContain('n=5&de=6');
    expect(patches[1].cuerpo).toMatchObject({
      issuerName: 'Salón Luna',
      hexBackgroundColor: '#7C3AED',
      reviewStatus: 'UNDER_REVIEW',
      programLogo: { sourceUri: { uri: 'https://bichomx.com/logo.png' } },
    });
  });
});
