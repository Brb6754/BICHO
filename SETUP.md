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
7. **Publicar.** Antes de pedir acceso de publicación en la consola,
   cambia el logo dibujado de `components/tenant-public/GoogleWalletBoton.tsx`
   por el SVG oficial de la guía de marca de Google Wallet.

Notas:
- El pase se actualiza solo (PATCH) cuando se pone o quita un sello o
  se canjea un premio. Si el negocio cambia la regla (sellos/premio),
  los pases ya guardados se ponen al día con el siguiente sello de cada
  clienta. El nombre, logo y color del negocio (la LoyaltyClass) se fijan
  la primera vez que alguien guarda un pase de ese negocio; hoy no se
  actualizan solos.
- Los logos tienen que ser URLs https públicas: en `localhost` Google
  no puede descargar el logo de respaldo.
