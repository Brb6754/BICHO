import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '@/lib/whatsapp/agente/fakeDb';
import { cifrarToken, descifrarToken } from '@/lib/payments/mpConnectCrypto';
import { leerCredencial } from '@/lib/billing/credenciales';
import { timbrarCotizacion } from '@/lib/billing/timbrar';

// Conectar un negocio a Facturapi, de la action a la base, con un
// Facturapi de mentiras en lugar de fetch. Ninguna prueba sale a internet.

const estado = vi.hoisted(() => ({ db: null as unknown, staff: { tenantId: 'T-A', role: 'owner' } }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => estado.db }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/products', () => ({ productosDe: async () => ({ facturacion: true }) }));
vi.mock('@/lib/auth/tenantStaff', () => ({
  StaffAccessError: class extends Error {},
  requireTenantStaff: vi.fn(async () => ({ ...estado.staff, userId: 'u-1', timezone: 'America/Mexico_City' })),
}));

import { activarAction, guardarDatosAction, revisarConexionAction, subirSelloAction } from './actions';

// Certificados autofirmados de prueba: el primero con OU (como los sellos del SAT), el segundo sin OU (como la e.firma).
const CSD = 'MIIBmjCCAT+gAwIBAgIUDvqPMVvX+wo4CVzpa6XOBQAxx7cwCgYIKoZIzj0EAwIwIjEPMA0GA1UECgwGUFJVRUJBMQ8wDQYDVQQLDAZNYXRyaXowHhcNMjYxMjE3MDMzNjI5WhcNMzYxMjE0MDMzNjI5WjAiMQ8wDQYDVQQKDAZQUlVFQkExDzANBgNVBAsMBk1hdHJpejBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABPRdo7MJytWue9YUmtQf8R789KEl9bS1qFDxKaaJ/bGfR9Ag3MGg+zlRMTMqtM/EwO/qsLqmICBttG2OWPZW1mujUzBRMB0GA1UdDgQWBBStv1U8WCH+5YqHk+Yz4QrPSV/XvTAfBgNVHSMEGDAWgBStv1U8WCH+5YqHk+Yz4QrPSV/XvTAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0kAMEYCIQCM/T4vluBBpLbECPBTfoVRQfR/jyGl617Yk2Dv5CPSUAIhAP/erL+EzizjvKwSZG9od76PirOrvWMnSWzP8dcvlpnY';
const FIEL = 'MIIBeDCCAR2gAwIBAgIUfAy5SM5byS6BV5DCMMMu4ywFxQ8wCgYIKoZIzj0EAwIwETEPMA0GA1UECgwGUFJVRUJBMB4XDTI2MTIxNzAzMzYyOVoXDTM2MTIxNDAzMzYyOVowETEPMA0GA1UECgwGUFJVRUJBMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEOMMfY1QZLrwalbBbBEX++LMqVD+W0DC6FaZLziDy3aszOlrXxlvYSRlBwm/clH1tb+9SaiG9WJNN2piCi0xRYqNTMFEwHQYDVR0OBBYEFNlUdezu0Pu4h6NlHoc+xt7UNcIvMB8GA1UdIwQYMBaAFNlUdezu0Pu4h6NlHoc+xt7UNcIvMA8GA1UdEwEB/wQFMAMBAf8wCgYIKoZIzj0EAwIDSQAwRgIhALlqtiX7ufgdrS66YQMWGubuDs0rwESW775QH55h7n3VAiEA9S7cyq63i2YOddm2UI3/TR7gHW5CJ9INKq5+xGoYqsc=';
const PASSWORD = 'Secreta-del-sello-9';

type Org = { id: string; legal: Record<string, unknown>; is_production_ready: boolean; pending_steps: { type: string; description: string }[]; certificate: object };
let orgs: Org[];
let pedidas: string[];
/** Cambia la respuesta de una petición: 'POST /organizations' → Response o error de red. */
let trampas: Record<string, () => Response>;
let consola: string[];

const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });

beforeEach(() => {
  orgs = [];
  pedidas = [];
  trampas = {};
  consola = [];
  estado.staff = { tenantId: 'T-A', role: 'owner' };
  process.env.FACTURAPI_USER_KEY = 'sk_user_secreta';
  process.env.MP_TOKEN_ENC_KEY = randomBytes(32).toString('base64');
  vi.spyOn(console, 'error').mockImplementation((...a) => void consola.push(JSON.stringify(a)));
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(url).toContain('https://www.facturapi.io/v2/');
    const u = new URL(url);
    const ruta = `${init.method} ${u.pathname.replace('/v2', '')}`;
    pedidas.push(ruta);
    const trampa = Object.entries(trampas).find(([k]) => ruta.startsWith(k));
    if (trampa) return trampa[1]();
    if (ruta === 'POST /organizations') {
      const org: Org = {
        id: `org-${orgs.length + 1}`,
        legal: { name: JSON.parse(init.body as string).name },
        is_production_ready: false,
        pending_steps: ['legal', 'certificate', 'manifiesto'].map((type) => ({ type, description: `Falta ${type}.` })),
        certificate: { has_certificate: false },
      };
      orgs.push(org);
      return json(org);
    }
    if (ruta === 'GET /organizations') return json({ data: orgs.filter((o) => String(o.legal.name).includes(u.searchParams.get('q')!)) });
    const org = orgs.find((o) => ruta.includes(`/${o.id}`));
    if (!org) return json({ message: 'No existe' }, 404);
    if (ruta.endsWith('/legal')) Object.assign(org.legal, JSON.parse(init.body as string));
    if (ruta.endsWith('/certificate')) {
      expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
      expect((init.body as FormData).get('password')).toBe(PASSWORD);
      org.legal.tax_id = 'GOMA850101AB1';
      org.certificate = { has_certificate: true, expires_at: '2030-12-16T00:00:00.000Z' };
    }
    if (ruta.endsWith('/apikeys/test')) return json('sk_test_de_prueba');
    if (ruta.endsWith('/apikeys/live')) return json('sk_live_de_verdad');
    return json(org);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.FACTURAPI_USER_KEY;
  delete process.env.MP_TOKEN_ENC_KEY;
});

function conBase(tablas: Parameters<typeof fakeDb>[0] = {}) {
  const f = fakeDb(tablas, { unicas: { tenant_billing_credentials: ['tenant_id'] } });
  estado.db = f.db;
  return f;
}
function form(campos: Record<string, string | Blob> = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}
const datos = (x: Record<string, string> = {}) => form({ nombre: 'Salón Ana', razon_social: 'maria  gomez alvarez', regimen: '626', cp: '34000', ...x });
const archivo = (b64: string, nombre: string) => new File([Buffer.from(b64, 'base64')], nombre);
const sello = (x: Record<string, string | Blob> = {}) =>
  form({ cer: archivo(CSD, '0001.cer'), key: archivo('AAAA', 'CSD_Matriz_GOMA850101AB1.key'), password: PASSWORD, ...x });
const fila = (t: Record<string, Record<string, unknown>[]>, tenant = 'T-A') => t.tenant_billing_credentials.find((r) => r.tenant_id === tenant)!;
const creadas = () => pedidas.filter((p) => p === 'POST /organizations').length;

describe('paso 1: datos fiscales', () => {
  it('crea la organización, guarda la llave de prueba cifrada y empieza en modo de prueba', async () => {
    const { tablas, db } = conBase();
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: true });
    expect(orgs[0].legal).toMatchObject({ name: 'Salón Ana', legal_name: 'MARIA GOMEZ ALVAREZ', tax_system: '626', address: { zip: '34000' } });
    expect(fila(tablas)).toMatchObject({ organization_id: 'org-1', live: false });
    expect(fila(tablas).api_key).toMatch(/^v1:/);
    expect(await leerCredencial(db, 'T-A')).toEqual({ organizationId: 'org-1', apiKey: 'sk_test_de_prueba', live: false });
  });

  it('doble clic: una sola organización, y volver a guardar corrige sin crear otra', async () => {
    conBase();
    const r = await Promise.all([guardarDatosAction('salon-a', datos()), guardarDatosAction('salon-a', datos())]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(creadas()).toBe(1);
    expect(await guardarDatosAction('salon-a', datos({ cp: '34100' }))).toMatchObject({ ok: true });
    expect(creadas()).toBe(1);
    expect(orgs[0].legal.address).toEqual({ zip: '34100' });
  });

  it('un rechazo claro se puede reintentar de inmediato', async () => {
    conBase();
    trampas['POST /organizations'] = () => json({ message: 'Nombre inválido' }, 400);
    expect(await guardarDatosAction('salon-a', datos())).toEqual({ ok: false, error: 'Nombre inválido' });
    trampas = {};
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: true });
    expect(orgs).toHaveLength(1);
  });

  it('si la creación se quedó sin respuesta, el reintento adopta la suelta en vez de duplicarla', async () => {
    const { tablas } = conBase();
    const real = fetch;
    vi.stubGlobal('fetch', async (u: string, i: RequestInit) => {
      const r = await real(u, i);
      if (i.method === 'POST') throw new TypeError('fetch failed');
      return r;
    });
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: false });
    expect(orgs).toHaveLength(1);
    vi.stubGlobal('fetch', real);
    // Mientras el apartado está vivo no se intenta otra vez.
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: false, error: expect.stringMatching(/un par de minutos/) });
    fila(tablas).updated_at = new Date(Date.now() - 3 * 60_000).toISOString();
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: true });
    expect(orgs).toHaveLength(1);
    expect(fila(tablas).organization_id).toBe('org-1');
  });

  it('no adopta la organización de otro negocio aunque se haya puesto su nombre', async () => {
    const { tablas } = conBase({
      tenant_billing_credentials: [
        { tenant_id: 'T-MALO', organization_id: 'org-1', api_key: 'sk_test_malo', live: false },
        { tenant_id: 'T-A', organization_id: null, api_key: null, updated_at: new Date(0).toISOString() },
      ],
    });
    orgs.push({ id: 'org-1', legal: { name: 'bicho T-A' }, is_production_ready: false, pending_steps: [], certificate: {} });
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: true });
    expect(fila(tablas).organization_id).toBe('org-2');
    expect(orgs[0].legal).toEqual({ name: 'bicho T-A' });
  });

  it('si falla después de crear, reintentar termina el trabajo', async () => {
    const { tablas } = conBase();
    trampas['GET /organizations/org-1/apikeys'] = () => json({ message: 'x' }, 500);
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: false });
    trampas = {};
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: true });
    expect(creadas()).toBe(1);
    expect(fila(tablas).api_key).toMatch(/^v1:/);
  });

  it('datos mal escritos no llegan a Facturapi', async () => {
    conBase();
    for (const x of [{ cp: '340' }, { regimen: '616' }, { razon_social: 'EMPRESA DEMO S.A. DE C.V.' }, { nombre: ' ' }] as Record<string, string>[]) {
      expect(await guardarDatosAction('salon-a', datos(x))).toMatchObject({ ok: false });
    }
    expect(pedidas).toEqual([]);
  });

  it('una conexión puesta a mano sin organización no se pisa', async () => {
    const { tablas } = conBase({ tenant_billing_credentials: [{ tenant_id: 'T-A', organization_id: null, api_key: 'sk_live_a_mano', live: true }] });
    expect(await guardarDatosAction('salon-a', datos())).toMatchObject({ ok: false });
    expect(fila(tablas).api_key).toBe('sk_live_a_mano');
    expect(pedidas).toEqual([]);
  });
});

describe('permisos, aislamiento y configuración', () => {
  it('quien no es dueño no puede nada', async () => {
    conBase({ tenant_billing_credentials: [{ tenant_id: 'T-A', organization_id: 'org-1', api_key: 'sk_test_x' }] });
    for (const role of ['admin', 'staff']) {
      estado.staff = { tenantId: 'T-A', role };
      for (const r of [guardarDatosAction('s', datos()), subirSelloAction('s', sello()), revisarConexionAction('s'), activarAction('s')]) {
        expect(await r).toEqual({ ok: false, error: expect.stringMatching(/Solo la dueña/) });
      }
    }
    expect(pedidas).toEqual([]);
  });

  it('cada negocio toca solo su organización, aunque el formulario mande otra', async () => {
    const { tablas } = conBase();
    await guardarDatosAction('salon-a', datos());
    estado.staff = { tenantId: 'T-B', role: 'owner' };
    expect(await guardarDatosAction('salon-b', datos({ nombre: 'B', organization_id: 'org-1', tenant_id: 'T-A' }))).toMatchObject({ ok: true });
    expect(await subirSelloAction('salon-b', sello({ organization_id: 'org-1' }))).toMatchObject({ ok: true });
    expect(fila(tablas, 'T-A').organization_id).toBe('org-1');
    expect(fila(tablas, 'T-B').organization_id).toBe('org-2');
    expect(orgs[0].legal).toMatchObject({ name: 'Salón Ana' });
    expect(orgs[0].certificate).toEqual({ has_certificate: false });
  });

  it('sin la llave de la cuenta o sin la de cifrado: mensaje amable, nada guardado', async () => {
    for (const falta of ['FACTURAPI_USER_KEY', 'MP_TOKEN_ENC_KEY']) {
      const guardada = process.env[falta];
      delete process.env[falta];
      const { tablas } = conBase();
      const r = await guardarDatosAction('salon-a', datos());
      expect(r).toEqual({ ok: false, error: expect.stringMatching(/Todavía no está disponible/) });
      expect(JSON.stringify(r)).not.toMatch(/KEY/);
      expect(tablas.tenant_billing_credentials ?? []).toHaveLength(0);
      process.env[falta] = guardada;
    }
    expect(pedidas).toEqual([]);
  });
});

describe('paso 2: sello digital', () => {
  beforeEach(async () => {
    conBase();
    await guardarDatosAction('salon-a', datos());
    pedidas = [];
  });

  it('lo sube, regresa el RFC y se puede cambiar después', async () => {
    expect(await subirSelloAction('salon-a', sello())).toEqual({ ok: true, rfc: 'GOMA850101AB1', manifiesto: false });
    expect(await subirSelloAction('salon-a', sello())).toMatchObject({ ok: true });
  });

  it('rechaza la e.firma, por el certificado o por el nombre de la llave, sin mandarla', async () => {
    const casos = [sello({ cer: archivo(FIEL, '0001.cer') }), sello({ key: archivo('AAAA', 'Claveprivada_FIEL_GOMA850101AB1.key') })];
    for (const c of casos) expect(await subirSelloAction('salon-a', c)).toEqual({ ok: false, error: expect.stringMatching(/e\.firma/) });
    expect(pedidas).toEqual([]);
  });

  it('rechaza extensiones, tamaños y campos raros', async () => {
    const grande = new File([new Uint8Array(51 * 1024)], 'x.key');
    const casos: Record<string, string | Blob>[] = [{ cer: archivo(CSD, 'x.pdf') }, { key: grande }, { cer: 'texto' }, { password: '' }];
    for (const x of casos) expect(await subirSelloAction('salon-a', sello(x))).toMatchObject({ ok: false });
    expect(pedidas).toEqual([]);
  });

  it('la contraseña nunca sale: ni en el error, ni en los logs', async () => {
    const respuestas = [
      () => json({ message: `La contraseña ${PASSWORD} no abre la llave` }, 400),
      () => json({ message: PASSWORD }, 500),
      () => {
        throw new Error(`falló con ${PASSWORD}`);
      },
      () => new Response(PASSWORD, { status: 200 }),
    ];
    for (const r of respuestas) {
      trampas['PUT /organizations/org-1/certificate'] = r;
      const res = await subirSelloAction('salon-a', sello());
      expect(res.ok).toBe(false);
      expect(JSON.stringify(res)).not.toContain(PASSWORD);
    }
    expect(consola.length).toBeGreaterThan(0);
    expect(consola.join()).not.toContain(PASSWORD);
    expect(consola.join()).not.toContain('sk_');
  });
});

describe('paso 4: facturas reales', () => {
  const cotizacion = (extra: Record<string, unknown[]> = {}) => ({
    quotes: [{ id: 'q-1', tenant_id: 'T-A', folio: 1, tax_rate: 16, discount_cents: 0, status: 'accepted', contact_id: null, factura_estado: 'timbrada' }],
    quote_items: [{ quote_id: 'q-1', description: 'Corte', quantity: 1, unit_price_cents: 10000, position: 0 }],
    ...extra,
  });
  const receptor = { rfc: 'XAXX010101000', legalName: 'CLIENTE', taxSystem: '616', zip: '34000' };

  it('se niega si Facturapi no la da por lista, y dice qué falta', async () => {
    const { tablas } = conBase();
    await guardarDatosAction('salon-a', datos());
    expect(await activarAction('salon-a')).toEqual({ ok: false, error: expect.stringMatching(/Falta manifiesto/) });
    expect(pedidas.some((p) => p.endsWith('/apikeys/live'))).toBe(false);
    expect(fila(tablas).live).toBe(false);
  });

  it('activa, guarda la llave real cifrada y la factura de prueba ya no bloquea la real', async () => {
    const ajena = { id: 'i-b', tenant_id: 'T-B', quote_id: 'q-b', provider: 'facturapi', status: 'stamped' };
    const { tablas, db } = conBase(cotizacion({ invoices: [ajena] }) as never);
    await guardarDatosAction('salon-a', datos());
    await subirSelloAction('salon-a', sello());
    const timbrar = (id: string, llaves: string[]) =>
      timbrarCotizacion(db, { tenantId: 'T-A', timezone: null }, 'q-1', { receptor }, {
        crear: async (llave) => (llaves.push(llave), { ok: true as const, data: { id, uuid: `U-${id}`, total: 116 } }),
      });
    const llaves: string[] = [];
    expect(await timbrar('p1', llaves)).toMatchObject({ ok: true });
    expect(tablas.invoices.find((i) => i.quote_id === 'q-1')).toMatchObject({ provider: 'facturapi_test', status: 'stamped' });

    Object.assign(orgs[0], { is_production_ready: true, pending_steps: [] });
    expect(await activarAction('salon-a')).toMatchObject({ ok: true });
    expect(fila(tablas)).toMatchObject({ live: true });
    expect(descifrarToken(String(fila(tablas).api_key))).toBe('sk_live_de_verdad');
    expect(tablas.invoices.find((i) => i.quote_id === 'q-1')).toMatchObject({ provider: 'facturapi_test', status: 'cancelled' });
    expect(tablas.quotes[0].factura_estado).toBeNull();
    expect(tablas.invoices.find((i) => i.id === 'i-b')).toMatchObject({ provider: 'facturapi', status: 'stamped' });

    expect(await timbrar('r1', llaves)).toMatchObject({ ok: true });
    expect(llaves).toEqual(['sk_test_de_prueba', 'sk_live_de_verdad']);
    expect(tablas.invoices.at(-1)).toMatchObject({ provider: 'facturapi_live', status: 'stamped' });

    // Activar otra vez no crea otra llave ni toca la factura real.
    pedidas = [];
    expect(await activarAction('salon-a')).toMatchObject({ ok: true });
    expect(pedidas).toEqual(['GET /organizations/org-1']);
    expect(tablas.invoices.at(-1)).toMatchObject({ provider: 'facturapi_live', status: 'stamped' });

    // Corregir datos ya conectado no lo regresa a modo de prueba.
    expect(await guardarDatosAction('salon-a', datos({ cp: '34200' }))).toMatchObject({ ok: true });
    expect((await leerCredencial(db, 'T-A'))?.live).toBe(true);
  });

  it('no activa si el régimen no es del tipo de RFC del sello', async () => {
    conBase();
    await guardarDatosAction('salon-a', datos({ regimen: '601' }));
    await subirSelloAction('salon-a', sello());
    Object.assign(orgs[0], { is_production_ready: true, pending_steps: [] });
    expect(await activarAction('salon-a')).toMatchObject({ ok: false, error: expect.stringMatching(/tipo de contribuyente/) });
  });
});

describe('leerCredencial', () => {
  it('lee llaves en texto plano y cifradas; una ilegible cuenta como sin conectar', async () => {
    const { db } = conBase({
      tenant_billing_credentials: [
        { tenant_id: 'T-1', organization_id: 'o', api_key: 'sk_live_plana' },
        { tenant_id: 'T-2', organization_id: 'o', api_key: cifrarToken('sk_test_cifrada') },
        { tenant_id: 'T-3', organization_id: 'o', api_key: 'v1:a:b:c' },
      ],
    });
    expect(await leerCredencial(db, 'T-1')).toMatchObject({ apiKey: 'sk_live_plana', live: true });
    expect(await leerCredencial(db, 'T-2')).toMatchObject({ apiKey: 'sk_test_cifrada', live: false });
    expect(await leerCredencial(db, 'T-3')).toMatchObject({ apiKey: null, live: false });
    expect(await leerCredencial(db, 'T-4')).toBeNull();
  });
});
