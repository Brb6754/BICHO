import { createSign } from 'node:crypto';
import { fondoPase, urlSellos } from './imagenes';
import type { Pase } from './pase';

// Google Wallet (Loyalty API). Sin SDK: el JWT es RS256 firmado con la
// llave de la service account (node:crypto), y la actualización es un
// PATCH a la API REST. Ver SETUP.md → "Google Wallet".
//
// Una LoyaltyClass por negocio y un LoyaltyObject por tarjeta. Los dos
// viajan dentro del JWT de "Guardar en Google Wallet": Google crea la
// clase y el objeto la primera vez que alguien guarda el pase, así que
// no hay que darlos de alta antes.
//
// Las funciones de armado son puras (reciben la config) para probarlas
// sin credenciales (google.test.ts).

export type GoogleWalletConfig = { issuerId: string; email: string; privateKey: string };

/** null = faltan variables: el botón no se muestra y no se llama a Google. */
export function googleWalletConfig(): GoogleWalletConfig | null {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID?.trim();
  const email = process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL?.trim();
  // En Vercel la llave se pega con "\n" literales; PEM necesita saltos reales.
  const privateKey = process.env.GOOGLE_WALLET_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  return issuerId && email && privateKey ? { issuerId, email, privateKey } : null;
}

// IDs: "<issuerId>.<sufijo>". La clase sale del tenant y el objeto de la
// tarjeta (uuid), nunca del token: el token es la llave del link público
// y el JWT se puede decodificar.
export const claseId = (issuerId: string, tenantId: string) => `${issuerId}.bicho-negocio-${tenantId}`;
export const objetoId = (issuerId: string, cardId: string) => `${issuerId}.bicho-tarjeta-${cardId}`;

const imagen = (uri: string, descripcion: string) => ({
  sourceUri: { uri },
  contentDescription: { defaultValue: { language: 'es-419', value: descripcion } },
});

export function loyaltyClass(cfg: GoogleWalletConfig, pase: Pase) {
  return {
    id: claseId(cfg.issuerId, pase.tenantId),
    issuerName: pase.negocio,
    programName: 'Tarjeta de lealtad',
    programLogo: imagen(pase.logoUrl, pase.negocio),
    hexBackgroundColor: fondoPase(pase.color),
    reviewStatus: 'UNDER_REVIEW',
  };
}

// Solo lo que cambia con cada sello: es también el cuerpo del PATCH.
export function camposVariables(pase: Pase) {
  return {
    heroImage: imagen(urlSellos(pase), `${pase.sellos} de ${pase.requeridos} sellos`),
    loyaltyPoints: { label: 'Sellos', balance: { string: `${pase.sellos} de ${pase.requeridos}` } },
    textModulesData: [
      pase.completa
        ? { id: 'premio', header: 'Tarjeta completa', body: `Ganaste: ${pase.premio.toLowerCase()}. Díselo a ${pase.negocio} en tu próxima visita.` }
        : { id: 'premio', header: 'Premio', body: pase.regla },
    ],
  };
}

export function loyaltyObject(cfg: GoogleWalletConfig, pase: Pase) {
  return {
    id: objetoId(cfg.issuerId, pase.cardId),
    classId: claseId(cfg.issuerId, pase.tenantId),
    state: 'ACTIVE',
    accountName: pase.nombre,
    ...camposVariables(pase),
    linksModuleData: { uris: [{ id: 'tarjeta', uri: pase.urlTarjeta, description: 'Ver mi tarjeta' }] },
  };
}

function firmarJwt(claims: object, privateKey: string): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const datos = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}`;
  return `${datos}.${createSign('RSA-SHA256').update(datos).sign(privateKey, 'base64url')}`;
}

export function saveJwt(cfg: GoogleWalletConfig, pase: Pase, ahora = new Date()): string {
  return firmarJwt(
    {
      iss: cfg.email,
      aud: 'google',
      typ: 'savetowallet',
      iat: Math.floor(ahora.getTime() / 1000),
      payload: { loyaltyClasses: [loyaltyClass(cfg, pase)], loyaltyObjects: [loyaltyObject(cfg, pase)] },
    },
    cfg.privateKey
  );
}

export const saveUrl = (cfg: GoogleWalletConfig, pase: Pase) => `https://pay.google.com/gp/v/save/${saveJwt(cfg, pase)}`;

// ── Actualización (PATCH) ───────────────────────────────────────────

let tokenCache: { token: string; vence: number } | null = null;

async function accessToken(cfg: GoogleWalletConfig): Promise<string> {
  const ahora = Math.floor(Date.now() / 1000);
  if (tokenCache && tokenCache.vence - 60 > ahora) return tokenCache.token;
  const assertion = firmarJwt(
    {
      iss: cfg.email,
      scope: 'https://www.googleapis.com/auth/wallet_object.issuer',
      aud: 'https://oauth2.googleapis.com/token',
      iat: ahora,
      exp: ahora + 3600,
    },
    cfg.privateKey
  );
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) throw new Error(`token de Google ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  tokenCache = { token: json.access_token, vence: ahora + json.expires_in };
  return json.access_token;
}

async function patch(cfg: GoogleWalletConfig, recurso: 'loyaltyClass' | 'loyaltyObject', id: string, cuerpo: object): Promise<void> {
  const res = await fetch(`https://walletobjects.googleapis.com/walletobjects/v1/${recurso}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${await accessToken(cfg)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  // Google crea la clase y el objeto al guardar: 404 = nadie ha guardado el pase.
  if (res.status === 404) return;
  if (!res.ok) throw new Error(`PATCH ${recurso} ${res.status}: ${await res.text()}`);
}

/** Pone los sellos al día en el pase guardado. */
export const actualizarObjetoGoogle = (cfg: GoogleWalletConfig, pase: Pase) =>
  patch(cfg, 'loyaltyObject', objetoId(cfg.issuerId, pase.cardId), camposVariables(pase));

/** Pone al día la marca del negocio (nombre, logo, color) en todos sus pases guardados. */
export const actualizarClaseGoogle = (cfg: GoogleWalletConfig, pase: Pase) =>
  patch(cfg, 'loyaltyClass', claseId(cfg.issuerId, pase.tenantId), loyaltyClass(cfg, pase));
