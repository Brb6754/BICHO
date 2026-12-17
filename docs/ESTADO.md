# Estado de bicho — nota de traspaso (16 dic 2026)

## Lo último (16 dic 2026) — empezar aquí
- **Google Wallet funcionando en producción** (b1810ce): acceso de publicación aprobado, 3 variables en Vercel, botón oficial es-419, banner con los sellos dibujados (`/api/wallet/sellos`) y logo preparado (`/api/wallet/logo`). Probado en un Android: guardar, y actualizarse a 5 de 6.
  - Un sello puesto por SQL no avisa a Google; abrir `/tarjeta/<token>/google-wallet` sí pone al día el pase.
  - Sin probar: poner el sello desde `/dashboard/lealtad`. A `casa-luma` se le prendió lealtad, pero no tiene ningún usuario; darle acceso a Bruno espera su OK.
  - Hay un cliente "Bruno Prueba Wallet" en `casa-luma` y en `spa` (Sarang); borrarlos cuando ya no sirvan.
  - Logos alojados fuera de bicho o del Storage propio no se procesan: Google recibe el original (caso Sarang).
  - Bruno descartó el degradado, el título "Club X" y las palomitas blancas.
- **Trámites**: RFC activo en RESICO y e.firma lista. Primera declaración mensual hacia el 17 ene 2027. La actividad de publicidad no está registrada.
- **Meta**: verificación del negocio enviada el 16 dic, en revisión (~2 días hábiles). Al aprobarse: agregar el número de la API, plantillas, System User + token, método de pago, webhook, variables `WHATSAPP_*`, publicar la app y probar cita y pedido.

### Siguiente paso
1. **Reels 17 al 23**: ponerles fecha; antes, confirmar que 14–16 se publicaron y buscar un borrador suelto del 17. Necesita la sesión de Business Suite. Falta elegir el cierre: "15 días gratis, sin tarjeta" o "Escríbenos y te dejamos tu agenda lista". Idea de reel: la tarjeta de lealtad en la Billetera con el logo del negocio.
2. `app/api/posts/imagen`: los logos webp transparentes probablemente salen con fondo negro en producción (sin corregir).
3. Copiloto: probar los expertos con respuestas reales; elegir las ideas tomadas de Oracle (recomendadas: botones "Ir a…", agentes de un clic y modo Auto).
4. Sin prisa: responder como hola@ desde Gmail (SMTP de Resend), escanear los QR impresos de ruleta y menú, detalles de Felpa y su dueño.

> Lo de abajo es de noviembre y principios de diciembre. Los "SIN correr" de las migraciones no se han vuelto a revisar: comprobar en Supabase antes de confiar en ellos.

## En producción (bichomx.com, master)
- Ola 2: Inventario, Comisiones, RESICO, Referidos (2dbcd21).
- 4 planes: Esencial $299 / Emprendedor $399 / Negocio $499 / Pro $799. Fuente única en `lib/billing/planes.ts`.
- Panel rediseñado "para señoras": un solo estilo claro sin modo oscuro, cobro desde la agenda, corte y "Ya le escribiste" en la base (874a4a9; `db/060_corte_y_contactos.sql` SIN correr, usa localStorage mientras tanto).
- Página de reservar con portada que colapsa al avanzar (modelo: lima-laca).
- Directorio y mapa en `/negocios` (requiere `db/055_directorio.sql`).
- Landing nueva + SEO con gráficos (f8c0341, 0a4ef3c):
  - `/para/*` (7 giros), `/funciones/*` (14), `/guias/*` (3).
  - sitemap y robots, OG, JSON-LD, Vercel Analytics (`cta_registro`, `alta_completada`).
- Search Console verificado y sitemap enviado. www → apex con 308 (Vercel).

- Dashboard móvil tipo app: tiles con colores de campaña (5dce738). Paleta en `lib/branding/moduloColores.ts`.
- UX del panel fase 1: auditoría, reglas y plan de 3 grupos en `docs/UX-PANEL.md`; primeros pasos, compartir link, toasts y menú por intención.
- Recepcionista IA por WhatsApp (919bf58), desplegada pero sin conectar:
  - Webhook: `/api/webhooks/whatsapp`.
  - Panel: `/dashboard/whatsapp`.
  - Migración `db/056` SIN correr.
  - Faltan: botón wa.me en reservar y la prueba real con el número (tope de mensajes y link en Sidebar ya hechos).
- Add-on Cotiza por WhatsApp (cotizar del catálogo, aceptar, facturar CFDI con constancia leída por Claude, seguimiento 48 h): migración `db/057` SIN correr, plantilla de seguimiento sin aprobar, precio por decidir ($1,499 propuesto), sin cobro (Mercado Pago por negocio = siguiente paso). Ver WHATSAPP_SETUP.md → "Cotiza".
- Bot de citas con anticipo por WhatsApp (18 nov): listas interactivas (servicio → especialista → día → hora), apartado de 15 min que se libera solo, recordatorios 24 h/2 h con Confirmo/Reagendar (plazo del negocio), seguimiento post-cita, panel Anticipos en `/dashboard/whatsapp` y demo `/panel/whatsapp`. Mercado Pago Connect (OAuth, el dinero va directo al negocio) listo para sandbox, apagado con `MP_CONNECT_ENABLED`. Migración `db/061_anticipos.sql` SIN correr; plantillas `WHATSAPP_TEMPLATE_RECORDATORIO/SEGUIMIENTO/APARTADO_VENCIDO` sin aprobar; cron `/api/cron/citas-whatsapp` diario (el de 2 h necesita cron externo cada 15 min). Ver WHATSAPP_SETUP.md §8–9.
- UX (19 nov): registro sugiere un link libre y aguanta sin señal, la prueba de 15 días se explica con fechas, "Descargar mis datos" (CSV, solo dueño) en Mi plan; la web de reservas ya pide el anticipo y "Ver mi cita" lo muestra y aplica el plazo; en el panel "Ya pagó / 1 h más / Liberar" y "Apartados por cobrar", e instrucciones de pago que el bot manda (`db/062_anticipo_instrucciones.sql` SIN correr). Botón "Agenda por WhatsApp" listo, oculto hasta que haya `WHATSAPP_CONTACTO`.
- UI (19 nov): Anticipos con página propia en Dinero para todos los planes; landing sin scroll lateral en teléfono y recordatorios mostrados como correo; panel de vendedores rehecho para el celular (recibo "te queda", alta rápida, toasts); Facturas/Reuniones/Mi marca/Referidos sin cortes a 375 px y sin mensajes de migración a la dueña. Decidir: si bicho le cobra al vendedor los mensajes de WhatsApp.
- Add-on Boost de clientes (Negocio/Pro, $399/mes, 300 msj/mes): lista VIP de cancelaciones + horas flojas con descuento de 20 min, panel `/dashboard/boost`, demo `/panel/boost`, cron diario `/api/cron/boost`. Migración `db/058` SIN correr, plantillas `WHATSAPP_TEMPLATE_BOOST_VIP/FLOJAS` sin aprobar, sin cobro. Ver WHATSAPP_SETUP.md → "Boost".

- Confirmación y recordatorio por WhatsApp **incluidos en los 3 planes** (dic 2026), desde el número compartido:
  - `whatsapp_enabled` prendido para todos (`db/063_whatsapp_avisos_incluidos.sql` SIN correr); el switch del admin queda de emergencia.
  - El cron de recordatorios ya no pide `regresan` (Esencial también recibe). WhatsApp con respaldo de correo.
  - Tope 300 avisos/mes por negocio (`TOPE_AVISOS_WHATSAPP_MES`); pasado, sale por correo.
  - Si la clienta contesta, cae en el negocio del último aviso (`whatsapp_messages`), no en "¿con qué negocio?".
  - Formulario de reserva avisa "Te enviaremos la confirmación y un recordatorio por WhatsApp."

- **Modo Pedidos + plan Emprendedor $399** (6 dic 2026):
  - Catálogo con variantes (precio y stock), foto, visible. Página pública `/pedir` con carrito, recoger/domicilio, fecha y notas, sin pago en línea.
  - Panel `/dashboard/pedidos`: Nuevo → Confirmado → Listo → Entregado / Cancelado, catálogo y ajustes (cupo diario, domicilio, citas sí/no).
  - Stock se descuenta al confirmar y regresa al cancelar; "Pagado" entra a caja una sola vez. Todo por RPC con candado (`crear_pedido`, `pedido_cambiar_estado`, `pedido_marcar_pagado`).
  - WhatsApp "pedido recibido" y "pedido listo" (tope mensual compartido) + correo si dejó email. Ver WHATSAPP_SETUP.md §10.
  - Emprendedor = Esencial + pedidos, caja, cotizaciones, copiloto. Pedidos también en Negocio/Pro (se prende desde admin/vendedor). Migración `db/064_pedidos.sql` SIN correr: sin ella `/pedir` da 404 y registrarse con Emprendedor falla con mensaje claro.

## Pendiente de Bruno
- WhatsApp de avisos (ver WHATSAPP_SETUP.md):
  1. Correr `db/021_whatsapp_addon.sql` si no está, luego `db/056_whatsapp_agente.sql` y `db/063_whatsapp_avisos_incluidos.sql`.
  2. Crear y aprobar en Meta las plantillas de confirmación y recordatorio (Utility, 5 variables).
  3. Cargar en Vercel: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_CONFIRMATION`, `WHATSAPP_TEMPLATE_REMINDER`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`.
- Pedidos: correr `db/064_pedidos.sql`; crear y aprobar en Meta `pedido_recibido` (5 var) y `pedido_listo` (4 var), Utility; cargar `WHATSAPP_TEMPLATE_PEDIDO_RECIBIDO` y `WHATSAPP_TEMPLATE_PEDIDO_LISTO` en Vercel. Opcional: Vercel Firewall en `/api/pedidos`. Falta: desmarcar pagado y reembolso al cancelar un pedido pagado.
- Correr `db/055_directorio.sql`.
- Google Business Profile y Bing Webmaster (importar desde Search Console).
- Chip para WhatsApp → `WHATSAPP_CONTACTO` en `lib/seo/sitio.ts` + Meta según `WHATSAPP_SETUP.md`.
- ~~Sacar el RFC~~ (listo). Hacer la prueba sandbox de Mercado Pago antes del ~28 nov.
- **Decidir:**
  1. Cupo fundador: 20 para siempre vs 10 por 12 meses (la junta recomienda 10/12).
  2. Oferta única de entrada: "agenda lista hoy, 15 días gratis, $299, si no te sirvió no pagas".
  3. WhatsApp en frío: pausar o seguir.
  4. Garantía de devolución.
  5. Comisión de aliados.

## Bugs y huecos conocidos
- No está claro con qué plan arranca la prueba de 15 días.
- Los avisos por WhatsApp ya se prometen en los 3 planes, pero no salen hasta que estén las plantillas y variables de Meta (mientras, correo).
- `MENSAJES.md` y la nota del vault tienen precios viejos ($300).
- Dev server :3005 roto (Turbopack + next/font Archivo). Para revisar, usar worktree + `next dev --webpack`.

## Ventas y marketing (en `redes/`)
- `ventas-fin-de-semana/PLAYBOOK-INGENIERO.md`: embudo, oferta, competencia, guion, experimentos.
- `ventas-fin-de-semana/{ventas,marketing,finanzas}/`: kit completo.
- `facebook-campana/v2/`:
  - `PROMPTS.md`: 8 posts del 16 al 29 nov.
  - `grupos.md`
  - `colores.md`: un color por servicio; reservas = morado + amarillo neón.
- Consejeros: `.claude/agents/consejero-*.md` + `redes/CONSEJEROS-REGLAS.md`.

## Ideas ofrecidas, sin arrancar
- "Reserva con bicho" en cada página de negocio (backlinks).
- Landings por ciudad.
- Más guías.
- Plantillas de WhatsApp.
- Actualizar la presentación: la lámina "viene" está vieja.
