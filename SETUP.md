# SETUP — pasos manuales de servicios externos

WhatsApp y Mercado Pago están en `WHATSAPP_SETUP.md`; Stripe en
`PAGOKIT_PRODUCTION_CHECKLIST.md`.

## Google Wallet (tarjeta de lealtad)

Código: `lib/wallet/` (`pase.ts` arma el pase sin proveedor, `google.ts`
firma el JWT y actualiza) y la ruta
`/t/[slug]/tarjeta/[token]/google-wallet`. Sin las tres variables el
botón no aparece y nada llama a Google.

1. **Issuer.** En la [Google Pay & Wallet Console](https://pay.google.com/business/console)
   → Google Wallet API, crea la cuenta de emisor (issuer). Copia el
   **Issuer ID** (solo números).
2. **Proyecto y API.** En [Google Cloud Console](https://console.cloud.google.com)
   crea (o elige) un proyecto y habilita **Google Wallet API**
   (APIs & Services → Library).
3. **Service account.** IAM & Admin → Service accounts → Create. No
   necesita roles de Cloud. Entra a ella → Keys → Add key → JSON y
   descarga el archivo. Guárdalo fuera del repo.
4. **Darle acceso al issuer.** De vuelta en la Wallet Console → Users
   → Invite user: el correo de la service account, con rol
   **Developer**.
5. **Variables** (en `.env.local` para local y en Vercel → Settings →
   Environment Variables para producción):
   - `GOOGLE_WALLET_ISSUER_ID` = el Issuer ID del paso 1
   - `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL` = `client_email` del JSON
   - `GOOGLE_WALLET_PRIVATE_KEY` = `private_key` del JSON, tal cual
     (con los `\n` literales en una línea funciona)
6. **Probar.** Abre la tarjeta pública de una clienta
   (`/t/<slug>/tarjeta/<token>`) en Android y toca "Agregar a Google
   Wallet". Mientras el issuer esté en modo demo, solo las cuentas que
   agregues como testers en la consola pueden guardar el pase.
7. **Publicar.** Hecho: acceso de publicación concedido (dic 2026), así que
   cualquier cuenta de Google puede guardar el pase. El botón ya es el SVG
   oficial (`public/google-wallet-es419.svg`).

Notas:
- El pase se actualiza solo (PATCH) cuando se pone o quita un sello o
  se canjea un premio. Si el negocio cambia la regla (sellos/premio),
  los pases ya guardados se ponen al día con el siguiente sello de cada
  clienta. Lo mismo el nombre, logo y color del negocio (la LoyaltyClass):
  se mandan junto con cada cambio de sellos.
- Imágenes del pase (públicas, Google las descarga): `/api/wallet/sellos`
  dibuja los sellos con lo que dice la URL y `/api/wallet/logo?n=<slug>`
  da el logo en cuadrado, sin transparencia y con margen para el recorte
  circular (usa sharp, que llega con next; si no carga, redirige al logo
  original). En `localhost` Google no puede descargarlas.

## Facturapi (facturas de cada negocio)

Código: `lib/billing/organizacion.ts` (alta, datos, sello, activar),
`lib/billing/credenciales.ts` (la llave de cada negocio) y la pantalla
`facturas/conexion/`. No hay migración nueva: usa db/033 a 036.

Lo que haces tú, una vez:

1. **Cuenta.** Crea (o usa) la cuenta de bicho en
   [dashboard.facturapi.io](https://dashboard.facturapi.io).
2. **User Key.** En [Integración](https://dashboard.facturapi.io/integration)
   copia la **User Key** (`sk_user_…`). No es la `sk_test_` ni la `sk_live_`:
   esta puede crear y cambiar las organizaciones de todos los negocios.
3. **Variables** (en `.env.local` y en Vercel → Settings → Environment
   Variables → Production, tipo Secret; luego vuelve a desplegar):
   - `FACTURAPI_USER_KEY` = la User Key
   - `MP_TOKEN_ENC_KEY` = 32 bytes en base64 (`openssl rand -base64 32`).
     Es la misma que cifra los tokens de Mercado Pago: **si ya existe en
     Vercel, no la cambies**. Si se pierde, cada negocio se vuelve a conectar.
4. **Suscripción "API de facturación CFDI"**: $299 MXN al mes más $0.60 por
   timbre, IVA incluido. Se cobra al contratar. Hace falta para facturas reales;
   según su página, el modo de prueba funciona sin ella.
   - **Confirma antes con ventas@facturapi.io**: sus preguntas frecuentes
     dicen RFC ilimitados en una suscripción, pero la guía de alta habla de
     una suscripción por organización. Pregunta: «¿una sola suscripción cubre
     facturas reales de todas las organizaciones de mi cuenta?».
5. **Prueba con tu propio negocio** antes de ofrecerlo: pasos 1 y 2, una
   factura de prueba, firma la carta manifiesto y activa.

Lo que hace cada dueña o dueño en su panel (Facturas): sus datos del SAT, su
sello digital (CSD), firmar la carta manifiesto en
[facturapi.io/manifiesto](https://www.facturapi.io/manifiesto) con su
e.firma, y activar. Solo el rol `owner` puede.

Notas:
- El `.key` y la contraseña del sello pasan por el servidor hacia Facturapi y
  no se guardan. La e.firma nunca pasa por bicho.
- Para activar se exige lo que diga Facturapi (`is_production_ready`).
- No pongas `live` o `api_key` a mano en `tenant_billing_credentials`. Las
  facturas sin la marca `facturapi_live` se tratan como de prueba.
- Si activar falla al guardar, puede quedar una llave real sin uso en el
  panel de Facturapi; se puede borrar ahí.
