import 'server-only';
import { X509Certificate } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cifrarToken } from '@/lib/payments/mpConnectCrypto';
import { PROVEEDOR_PRUEBA, leerCredencial } from './credenciales';
import {
  createLiveApiKey,
  createOrganization,
  getOrganization,
  getTestApiKey,
  searchOrganizations,
  updateOrganizationLegal,
  uploadOrganizationCertificate,
  uploadOrganizationLogo,
  type DatosLegales,
  type FacturapiError,
  type Organizacion,
} from './facturapi';
import { REGIMENES_EMISOR, normalizarRazonSocial, regimenValido, tipoPersona } from './validarFiscal';

// Conectar un negocio para que facture: su organización en Facturapi, sus
// datos fiscales, su sello digital y la llave real. Quien llama
// (facturas/conexion/actions.ts) ya comprobó que es el dueño.
//
// FACTURAPI_USER_KEY manda sobre TODOS los negocios: no sale de este
// archivo, y el id de la organización se lee SIEMPRE de la fila del
// negocio, nunca de lo que mande el navegador.

type Falla = { ok: false; error: string };
export type Resultado = { ok: true; org: Organizacion } | Falla;

const falla = (error: string): Falla => ({ ok: false, error });
const NO_DISPONIBLE = 'Todavía no está disponible conectar tu facturación. Escríbenos y te avisamos en cuanto lo esté.';
const INTENTA = 'No pudimos guardar el cambio. Inténtalo otra vez en un momento.';

/** La llave de la cuenta, solo si además se puede cifrar lo que se va a guardar. La causa va al log, nunca a la pantalla. */
function llaveDeCuenta(): string | null {
  const llave = process.env.FACTURAPI_USER_KEY?.trim();
  if (!llave) {
    console.error('[facturacion] falta FACTURAPI_USER_KEY: nadie puede conectar su negocio');
    return null;
  }
  try {
    cifrarToken('');
  } catch {
    console.error('[facturacion] falta MP_TOKEN_ENC_KEY (32 bytes en base64): no se guardan llaves sin cifrar');
    return null;
  }
  return llave;
}

export const conexionDisponible = () => llaveDeCuenta() !== null;

/** Un 400 trae el motivo real (de Facturapi o del SAT) y se enseña tal cual; lo demás no es algo que la dueña pueda arreglar. */
function deFacturapi(r: FacturapiError, paso: string): Falla {
  if ([400, 409, 413, 415, 422].includes(r.status)) return falla(r.message);
  console.error('[facturacion] Facturapi falló', { paso, status: r.status });
  if ([401, 402, 403].includes(r.status)) return falla(NO_DISPONIBLE);
  return falla('El servicio de facturas no contestó. Espera un par de minutos e inténtalo otra vez.');
}

// ── 1. La organización y sus datos fiscales ─────────────────────────

const APARTADO_MS = 2 * 60 * 1000;

/**
 * El id de la organización del negocio; la crea si no tiene.
 *
 * Crear no es idempotente del lado de Facturapi, así que primero se APARTA
 * el turno en la fila del negocio (tenant_id es la llave primaria): de dos
 * clics simultáneos solo uno llega a crear. Si ese intento muere a medias,
 * el apartado caduca, y el siguiente busca por nombre la organización que
 * pudo quedar suelta antes de hacer otra.
 */
async function asegurarOrganizacion(db: SupabaseClient, llave: string, tenantId: string): Promise<{ ok: true; id: string } | Falla> {
  const { data: fila, error: eFila } = await db
    .from('tenant_billing_credentials')
    .select('organization_id, api_key')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (eFila) {
    console.error('[facturacion] leer conexión', { code: eFila.code });
    return falla(INTENTA);
  }
  if (fila?.organization_id) return { ok: true, id: fila.organization_id };
  // Llave puesta a mano sin su organización: crear otra cambiaría a nombre de quién se factura.
  if (fila?.api_key) return falla('Tu negocio ya está conectado y lo hicimos nosotros. Escríbenos para cambiar tus datos.');

  const enCurso = falla('Ya estamos guardando tus datos. Espera un par de minutos e inténtalo otra vez.');
  const ahora = new Date();
  if (!fila) {
    const { error } = await db.from('tenant_billing_credentials').insert({ tenant_id: tenantId, live: false, updated_at: ahora.toISOString() });
    if (error?.code === '23505') return enCurso;
    if (error) {
      console.error('[facturacion] apartar conexión', { code: error.code });
      return falla(INTENTA);
    }
  } else {
    const { data } = await db
      .from('tenant_billing_credentials')
      .update({ updated_at: ahora.toISOString() })
      .eq('tenant_id', tenantId)
      .is('organization_id', null)
      .lt('updated_at', new Date(ahora.getTime() - APARTADO_MS).toISOString())
      .select('tenant_id');
    if (!data?.length) return enCurso;
  }

  // Nombre provisional con el id del negocio: es lo que deja reconocerla si
  // se queda suelta. El nombre bueno entra enseguida con los datos fiscales.
  const nombre = `bicho ${tenantId}`;
  let id: string | null = null;
  if (fila) {
    const busqueda = await searchOrganizations(llave, nombre);
    if (!busqueda.ok) return deFacturapi(busqueda, 'buscar organización');
    const suelta = busqueda.data.data?.find((o) => o.legal?.name === nombre);
    if (suelta) {
      // El nombre comercial lo escribe cada dueño: sin esta revisión, alguien
      // que le pusiera a la suya el id de otro negocio recibiría su sello.
      const { data: ajena, error } = await db.from('tenant_billing_credentials').select('tenant_id').eq('organization_id', suelta.id).limit(1);
      if (error) return falla(INTENTA);
      if (!ajena?.length) id = suelta.id;
    }
  }
  if (!id) {
    const creada = await createOrganization(llave, nombre);
    if (!creada.ok) {
      // Con un rechazo claro no se creó nada: se suelta el apartado para reintentar ya.
      if (creada.status >= 400 && creada.status < 500) {
        await db.from('tenant_billing_credentials').update({ updated_at: new Date(0).toISOString() }).eq('tenant_id', tenantId).is('organization_id', null);
      }
      return deFacturapi(creada, 'crear organización');
    }
    id = creada.data.id;
  }

  const { data: guardada, error } = await db
    .from('tenant_billing_credentials')
    .update({ organization_id: id, live: false, updated_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .is('organization_id', null)
    .select('tenant_id');
  if (error || !guardada?.length) {
    console.error('[facturacion] guardar organización', { tenantId, code: error?.code });
    return falla('Tus datos quedaron a medias. Espera un par de minutos y vuelve a guardar.');
  }
  return { ok: true, id };
}

/** Empieza en modo de prueba: guarda la llave de prueba si la fila todavía no tiene ninguna. */
async function asegurarLlavePrueba(db: SupabaseClient, llave: string, tenantId: string, id: string): Promise<Falla | null> {
  const { data: fila } = await db.from('tenant_billing_credentials').select('api_key').eq('tenant_id', tenantId).maybeSingle();
  if (fila?.api_key) return null;
  const r = await getTestApiKey(llave, id);
  if (!r.ok) return deFacturapi(r, 'llave de prueba');
  if (typeof r.data !== 'string' || !r.data.startsWith('sk_test_')) {
    console.error('[facturacion] la llave de prueba llegó con otro formato');
    return falla(INTENTA);
  }
  const { error } = await db
    .from('tenant_billing_credentials')
    .update({ api_key: cifrarToken(r.data), live: false, updated_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .is('api_key', null);
  if (error) {
    console.error('[facturacion] guardar llave de prueba', { tenantId, code: error.code });
    return falla(INTENTA);
  }
  return null;
}

export type FormDatosFiscales = Record<
  'nombre' | 'razon_social' | 'regimen' | 'cp' | 'calle' | 'exterior' | 'interior' | 'colonia' | 'ciudad' | 'municipio' | 'estado' | 'telefono' | 'correo',
  string
>;

/** Lo que se puede revisar sin preguntarle al SAT. El RFC no se pide: Facturapi lo lee del sello. */
export function revisarDatos(f: Partial<FormDatosFiscales>): { ok: true; datos: DatosLegales } | Falla {
  const t = (v: unknown) => String(v ?? '').trim().slice(0, 100);
  const legal_name = normalizarRazonSocial(f.razon_social);
  const tax_system = t(f.regimen);
  const zip = t(f.cp);
  if (!t(f.nombre)) return falla('Escribe el nombre de tu negocio.');
  if (legal_name.length < 2 || legal_name.length > 100) return falla('Escribe tu nombre o razón social igualito a tu constancia del SAT.');
  if (/(\bDE\s*C\.?\s*V\.?|\bDE\s*R\.?\s*L\.?)$/.test(legal_name)) {
    return falla('Escribe la razón social sin el final «S.A. de C.V.» o «S. de R.L.»: así la pide el SAT.');
  }
  if (!REGIMENES_EMISOR.some((r) => r.clave === tax_system)) return falla('Elige cómo pagas impuestos. Viene en tu constancia, en «Regímenes».');
  if (!/^\d{5}$/.test(zip)) return falla('El código postal tiene 5 números. Es el de tu constancia del SAT.');

  const opcionales = {
    street: t(f.calle),
    exterior: t(f.exterior),
    interior: t(f.interior),
    neighborhood: t(f.colonia),
    city: t(f.ciudad),
    municipality: t(f.municipio),
    state: t(f.estado),
  };
  return {
    ok: true,
    datos: {
      name: t(f.nombre),
      legal_name,
      tax_system,
      ...(t(f.telefono) ? { phone: t(f.telefono) } : {}),
      ...(t(f.correo) ? { support_email: t(f.correo) } : {}),
      address: { ...Object.fromEntries(Object.entries(opcionales).filter(([, v]) => v)), zip },
    },
  };
}

export async function guardarDatosFiscales(db: SupabaseClient, tenantId: string, form: Partial<FormDatosFiscales>): Promise<Resultado> {
  const revisados = revisarDatos(form);
  if (!revisados.ok) return revisados;
  const llave = llaveDeCuenta();
  if (!llave) return falla(NO_DISPONIBLE);

  const o = await asegurarOrganizacion(db, llave, tenantId);
  if (!o.ok) return o;
  // Antes que los datos: si la llave falla, el paso sigue pendiente y volver a guardar lo arregla.
  const sinLlave = await asegurarLlavePrueba(db, llave, tenantId, o.id);
  if (sinLlave) return sinLlave;
  const r = await updateOrganizationLegal(llave, o.id, revisados.datos);
  return r.ok ? { ok: true, org: r.data } : deFacturapi(r, 'datos fiscales');
}

// ── 2. El sello digital ─────────────────────────────────────────────

const SELLO_MAX_BYTES = 50 * 1024;

/**
 * ¿Subió la e.firma en vez del sello? Es la confusión más común: las dos
 * son un .cer y un .key del SAT. Solo los sellos llevan OU (la sucursal) en
 * el certificado; es la misma regla de phpcfdi/credentials (satType). El
 * programa Certifica además nombra la llave «Claveprivada_FIEL_…».
 */
export function esEfirma(cer: Uint8Array, nombreKey: string): boolean {
  if (/fiel/i.test(nombreKey)) return true;
  try {
    return !/^OU=./m.test(new X509Certificate(cer).subject);
  } catch {
    // No se pudo leer: que lo juzgue Facturapi, que sabe decir por qué.
    return false;
  }
}

export async function subirSello(
  db: SupabaseClient,
  tenantId: string,
  form: { cer: unknown; key: unknown; password: unknown }
): Promise<Resultado> {
  const { cer, key, password } = form;
  const bien = (f: unknown, ext: string): f is File => f instanceof File && f.size > 0 && f.size <= SELLO_MAX_BYTES && f.name.toLowerCase().endsWith(ext);
  if (!bien(cer, '.cer')) return falla('Elige el archivo de tu sello que termina en .cer. Pesa muy poquito, menos de 50 KB.');
  if (!bien(key, '.key')) return falla('Elige el archivo de tu sello que termina en .key. Pesa muy poquito, menos de 50 KB.');
  if (typeof password !== 'string' || !password || password.length > 256) return falla('Escribe la contraseña de tu sello digital.');

  const cerBytes = new Uint8Array(await cer.arrayBuffer());
  if (esEfirma(cerBytes, key.name)) {
    return falla('Esos archivos son de tu e.firma, no de tu sello digital. No los guardamos. Busca los del sello (CSD): su .key empieza con «CSD».');
  }

  const c = await conOrganizacion(db, tenantId);
  if (!c.ok) return c;
  const r = await uploadOrganizationCertificate(c.llave, c.id, { cer: cerBytes, key: await key.arrayBuffer(), password });
  if (!r.ok) {
    // Por si algún día el rechazo citara lo que mandamos.
    if (r.message.includes(password)) r.message = 'No pudimos abrir tu sello con esa contraseña. Revisa los archivos y la contraseña.';
    return deFacturapi(r, 'sello digital');
  }
  return { ok: true, org: r.data };
}

export async function subirLogo(db: SupabaseClient, tenantId: string, logo: { bytes: BlobPart; mime: 'image/jpeg' | 'image/png' }): Promise<Resultado> {
  const c = await conOrganizacion(db, tenantId);
  if (!c.ok) return c;
  const r = await uploadOrganizationLogo(c.llave, c.id, logo);
  return r.ok ? { ok: true, org: r.data } : deFacturapi(r, 'logo');
}

// ── 3. Cómo va ──────────────────────────────────────────────────────

async function conOrganizacion(db: SupabaseClient, tenantId: string): Promise<{ ok: true; llave: string; id: string } | Falla> {
  const llave = llaveDeCuenta();
  if (!llave) return falla(NO_DISPONIBLE);
  const cred = await leerCredencial(db, tenantId);
  if (!cred?.organizationId) return falla('Primero guarda tus datos fiscales (el paso 1).');
  return { ok: true, llave, id: cred.organizationId };
}

export async function consultarOrganizacion(db: SupabaseClient, tenantId: string): Promise<Resultado> {
  const c = await conOrganizacion(db, tenantId);
  if (!c.ok) return c;
  const r = await getOrganization(c.llave, c.id);
  return r.ok ? { ok: true, org: r.data } : deFacturapi(r, 'consultar');
}

/** Lo que enseña la pantalla. Sin ids ni llaves: esto viaja al navegador. */
export type EstadoConexion = {
  datos: boolean;
  sello: boolean;
  manifiesto: boolean;
  /** Facturapi ya la da por lista para facturas reales. */
  lista: boolean;
  faltaLogo: boolean;
  /** Las facturas que se hagan ya son de verdad. */
  live: boolean;
  rfc: string | null;
  venceSello: string | null;
  legal: Partial<FormDatosFiscales>;
};

export function estadoDe(org: Organizacion | null, live: boolean): EstadoConexion {
  const l = org?.legal;
  const lista = org?.is_production_ready === true;
  const pendientes = org?.pending_steps?.map((p) => p.type);
  const hecho = (tipo: string) => lista || (pendientes !== undefined && !pendientes.includes(tipo));
  const sello = org?.certificate?.has_certificate === true;
  return {
    datos: Boolean(l?.legal_name && l.tax_system && l.address?.zip) && !pendientes?.includes('legal'),
    sello,
    manifiesto: sello && hecho('manifiesto'),
    lista,
    faltaLogo: pendientes?.includes('logo') === true,
    live,
    rfc: l?.tax_id ?? null,
    venceSello: org?.certificate?.expires_at ?? null,
    legal: l?.legal_name
      ? {
          nombre: l.name ?? '',
          razon_social: l.legal_name,
          regimen: l.tax_system ?? '',
          cp: l.address?.zip ?? '',
          calle: l.address?.street ?? '',
          exterior: l.address?.exterior ?? '',
          interior: l.address?.interior ?? '',
          colonia: l.address?.neighborhood ?? '',
          ciudad: l.address?.city ?? '',
          municipio: l.address?.municipality ?? '',
          estado: l.address?.state ?? '',
          telefono: l.phone ?? '',
          correo: l.support_email ?? '',
        }
      : {},
  };
}

// ── 4. Pasar a facturas reales ──────────────────────────────────────

/**
 * Las facturas de prueba dejan su lugar: el índice de db/036 permite una
 * sola factura viva por cotización, y la de prueba bloquearía la real.
 */
async function liberarPruebas(db: SupabaseClient, tenantId: string): Promise<boolean> {
  const { data, error } = await db
    .from('invoices')
    .update({ status: 'cancelled', cancelled_at: new Date().toISOString(), provider: PROVEEDOR_PRUEBA })
    .eq('tenant_id', tenantId)
    .in('provider', ['facturapi', PROVEEDOR_PRUEBA])
    .in('status', ['draft', 'stamped'])
    .select('quote_id');
  if (error) {
    console.error('[facturacion] liberar facturas de prueba', { tenantId, code: error.code });
    return false;
  }
  const quotes = (data ?? []).map((i) => i.quote_id).filter(Boolean);
  if (quotes.length) {
    // Que el asistente de WhatsApp pueda volver a ofrecer la factura. Sin db/057 la columna no existe y no hay nada que soltar.
    await db.from('quotes').update({ factura_estado: null }).eq('tenant_id', tenantId).eq('factura_estado', 'timbrada').in('id', quotes);
  }
  return true;
}

export async function activarFacturasReales(db: SupabaseClient, tenantId: string): Promise<Resultado> {
  const actual = await consultarOrganizacion(db, tenantId);
  if (!actual.ok) return actual;
  const { org } = actual;
  const cred = await leerCredencial(db, tenantId);
  if (cred?.live) return actual;

  if (org.is_production_ready !== true) {
    const faltan = org.pending_steps?.map((p) => p.description).filter(Boolean).join(' ');
    return falla(`Todavía falta algo para hacer facturas reales.${faltan ? ` ${faltan}` : ''}`);
  }
  if (org.legal?.tax_id && org.legal.tax_system && !regimenValido(org.legal.tax_system, tipoPersona(org.legal.tax_id))) {
    return falla('Tu tipo de contribuyente no corresponde al RFC de tu sello. Corrígelo en el paso 1 con lo que dice tu constancia.');
  }

  const llave = llaveDeCuenta();
  if (!llave || !cred?.organizationId) return falla(NO_DISPONIBLE);
  if (!(await liberarPruebas(db, tenantId))) return falla(INTENTA);

  // Dos activaciones a la vez crean dos llaves y gana la última que se
  // guarda; las dos sirven y la otra nadie la conserva.
  const r = await createLiveApiKey(llave, cred.organizationId);
  if (!r.ok) return deFacturapi(r, 'llave real');
  if (typeof r.data !== 'string' || !r.data.startsWith('sk_live_')) {
    console.error('[facturacion] la llave real llegó con otro formato');
    return falla(INTENTA);
  }
  const { data, error } = await db
    .from('tenant_billing_credentials')
    .update({ api_key: cifrarToken(r.data), live: true, updated_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('organization_id', cred.organizationId)
    .select('tenant_id');
  if (error || !data?.length) {
    console.error('[facturacion] guardar llave real', { tenantId, code: error?.code });
    return falla(INTENTA);
  }
  // Otra vez, por si alguien hizo una factura de prueba mientras se activaba.
  await liberarPruebas(db, tenantId);
  return actual;
}
