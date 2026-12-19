// Cliente de Facturapi.
//
// El timbrado de un CFDI solo lo puede emitir un PAC autorizado por el
// SAT, así que la experiencia vive en bicho y la emisión pasa por aquí.
//
// ENDPOINTS VERIFICADOS contra docs.facturapi.io el 2026-10-08:
//   POST   /v2/invoices                  crear y timbrar
//   GET    /v2/invoices/{id}/pdf         descargar PDF
//   GET    /v2/invoices/{id}/xml         descargar XML
//   DELETE /v2/invoices/{id}?motive=..   cancelar (motive 01..04,
//                                        substitution opcional)
// El folio fiscal llega en el campo `uuid` de la factura.
//
// Organizations (alta del negocio, datos fiscales, sello, logo y llaves):
// verificados el 2026-12-16 contra la especificación OpenAPI oficial
// (docs.facturapi.io). Nunca se han llamado con una cuenta real. Usan la
// llave de la CUENTA (sk_user_…), no la de un negocio: ver organizacion.ts.

const BASE = 'https://www.facturapi.io/v2';

export type FacturapiError = { ok: false; status: number; message: string };
export type FacturapiOk<T> = { ok: true; data: T };
export type FacturapiResult<T> = FacturapiOk<T> | FacturapiError;

/** Lo que devuelve una factura timbrada, recortado a lo que bicho guarda. */
export type StampedInvoice = {
  id: string;
  /** Folio fiscal del SAT. */
  uuid?: string | null;
  series?: string | null;
  folio_number?: number | null;
  total?: number | null;
  verification_url?: string | null;
  status?: string | null;
};

async function call<T>(
  apiKey: string,
  method: string,
  path: string,
  body?: unknown,
  timeoutMs?: number
): Promise<FacturapiResult<T>> {
  const multipart = body instanceof FormData;
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
      headers: {
        // La llave decide el ambiente (prueba o producción) Y la
        // organización que emite. No hay un parámetro de tenant: el
        // tenant ES la llave.
        Authorization: `Bearer ${apiKey}`,
        // En multipart el Content-Type (con su boundary) lo pone fetch.
        ...(multipart ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
      cache: 'no-store',
    });

    if (!res.ok) {
      // Facturapi devuelve el motivo del rechazo del SAT en el cuerpo, y
      // es justo lo que el negocio necesita leer ("el código postal del
      // receptor no coincide"). Perderlo a cambio de un "error 400"
      // convierte un problema resoluble en un misterio.
      let message = `Facturapi respondió ${res.status}`;
      try {
        const detalle = (await res.json()) as { message?: string };
        if (detalle?.message) message = detalle.message;
      } catch {
        // Cuerpo no-JSON: nos quedamos con el mensaje genérico.
      }
      return { ok: false, status: res.status, message };
    }

    // JSON.parse cita el texto recibido en su error, y aquí ese texto puede
    // ser una llave: el error nunca sale de este bloque.
    const texto = await res.text();
    try {
      return { ok: true, data: JSON.parse(texto) as T };
    } catch {
      // La doc no aclara si las llaves llegan como string JSON o texto pelón.
      if (/^sk_(test|live)_\S+$/.test(texto.trim())) return { ok: true, data: texto.trim() as T };
      return { ok: false, status: res.status, message: 'Facturapi contestó algo que no entendimos.' };
    }
  } catch (e) {
    // Sin red o con Facturapi caído. No se lanza: quien llama decide qué
    // enseñar, y una factura fallida nunca debe tumbar la pantalla desde
    // la que se pidió.
    return { ok: false, status: 0, message: e instanceof Error ? e.message : 'No se pudo conectar.' };
  }
}

/**
 * Timbra una factura.
 *
 * `payload` va tal cual a Facturapi. No se tipa campo por campo a
 * propósito: el catálogo del SAT y la forma del LineItem cambian del
 * lado de ellos, y un tipo nuestro desactualizado rechazaría facturas
 * válidas. La construcción vive en `lib/billing/fromQuote.ts`.
 */
export function createInvoice(
  apiKey: string,
  payload: Record<string, unknown>
): Promise<FacturapiResult<StampedInvoice>> {
  return call<StampedInvoice>(apiKey, 'POST', '/invoices', payload);
}

/**
 * Cancela una factura ya timbrada.
 *
 * `motive` es obligatorio y es un catálogo del SAT:
 *   01 emitida con errores con relación   02 emitida con errores sin relación
 *   03 no se llevó a cabo la operación    04 operación nominativa en la global
 * Con 01 hay que mandar además la factura que la sustituye.
 */
export function cancelInvoice(
  apiKey: string,
  invoiceId: string,
  motive: '01' | '02' | '03' | '04',
  substitution?: string
): Promise<FacturapiResult<StampedInvoice>> {
  const qs = new URLSearchParams({ motive });
  if (substitution) qs.set('substitution', substitution);
  return call<StampedInvoice>(apiKey, 'DELETE', `/invoices/${invoiceId}?${qs.toString()}`);
}

/**
 * Descarga el PDF o el XML. Devuelve los bytes, no un enlace: el enlace
 * necesitaría la llave secreta en el navegador.
 */
export async function downloadInvoiceFile(
  apiKey: string,
  invoiceId: string,
  formato: 'pdf' | 'xml'
): Promise<FacturapiResult<ArrayBuffer>> {
  try {
    const res = await fetch(`${BASE}/invoices/${invoiceId}/${formato}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, status: res.status, message: `No se pudo descargar el ${formato}.` };
    return { ok: true, data: await res.arrayBuffer() };
  } catch (e) {
    return { ok: false, status: 0, message: e instanceof Error ? e.message : 'No se pudo conectar.' };
  }
}

// ── Organizaciones ──────────────────────────────────────────────────
// `userKey` es la llave de la cuenta de bicho (sk_user_…): manda sobre
// TODOS los negocios. Solo la usa lib/billing/organizacion.ts.

/** Con límite de tiempo, al revés que timbrar: abortar un timbrado a medias invita a duplicar el CFDI. */
const TIMEOUT_ORG_MS = 15_000;

export type DatosLegales = {
  name: string;
  legal_name: string;
  tax_system: string;
  phone?: string;
  support_email?: string;
  address: Partial<Record<'street' | 'exterior' | 'interior' | 'neighborhood' | 'city' | 'municipality' | 'state', string>> & { zip: string };
};

export type Organizacion = {
  id: string;
  is_production_ready?: boolean;
  pending_steps?: { type: string; description?: string }[];
  /** `tax_id` (el RFC) no se manda: Facturapi lo lee del sello digital. */
  legal?: Partial<DatosLegales> & { tax_id?: string | null };
  certificate?: { has_certificate?: boolean; expires_at?: string | null };
};

const org = (id: string) => `/organizations/${encodeURIComponent(id)}`;

export const createOrganization = (userKey: string, name: string) =>
  call<Organizacion>(userKey, 'POST', '/organizations', { name }, TIMEOUT_ORG_MS);

export const searchOrganizations = (userKey: string, q: string) =>
  call<{ data?: Organizacion[] }>(userKey, 'GET', `/organizations?${new URLSearchParams({ q })}`, undefined, TIMEOUT_ORG_MS);

export const getOrganization = (userKey: string, id: string) =>
  call<Organizacion>(userKey, 'GET', org(id), undefined, TIMEOUT_ORG_MS);

export const updateOrganizationLegal = (userKey: string, id: string, datos: DatosLegales) =>
  call<Organizacion>(userKey, 'PUT', `${org(id)}/legal`, datos, TIMEOUT_ORG_MS);

/** Sube o reemplaza el sello digital. El archivo y su contraseña solo pasan por aquí: no se guardan ni se registran. */
export function uploadOrganizationCertificate(userKey: string, id: string, sello: { cer: BlobPart; key: BlobPart; password: string }) {
  const fd = new FormData();
  fd.set('cer', new Blob([sello.cer]), 'sello.cer');
  fd.set('key', new Blob([sello.key]), 'sello.key');
  fd.set('password', sello.password);
  return call<Organizacion>(userKey, 'PUT', `${org(id)}/certificate`, fd, TIMEOUT_ORG_MS);
}

export function uploadOrganizationLogo(userKey: string, id: string, logo: { bytes: BlobPart; mime: 'image/jpeg' | 'image/png' }) {
  const fd = new FormData();
  fd.set('file', new Blob([logo.bytes], { type: logo.mime }), logo.mime === 'image/png' ? 'logo.png' : 'logo.jpg');
  return call<Organizacion>(userKey, 'PUT', `${org(id)}/logo`, fd, TIMEOUT_ORG_MS);
}

export const getTestApiKey = (userKey: string, id: string) =>
  call<string>(userKey, 'GET', `${org(id)}/apikeys/test`, undefined, TIMEOUT_ORG_MS);

/** Crea una llave real NUEVA cada vez (no invalida las anteriores) y Facturapi la enseña solo esta vez. */
export const createLiveApiKey = (userKey: string, id: string) =>
  call<string>(userKey, 'PUT', `${org(id)}/apikeys/live`, undefined, TIMEOUT_ORG_MS);
