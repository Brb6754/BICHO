-- ============================================================
-- 063 — Confirmación y recordatorio por WhatsApp en TODOS los planes.
--
-- Decisión de Bruno (dic 2026): los avisos de cita salen desde el número
-- compartido de bicho para todos los negocios, sin costo extra. Lo que
-- protege el costo es el tope mensual por negocio en código
-- (TOPE_AVISOS_WHATSAPP_MES en lib/billing/planes.ts), no este flag.
--
-- `whatsapp_enabled` deja de ser "extra pagado" y queda como interruptor
-- de emergencia del admin: prendido por defecto y en todos los negocios
-- que ya existen.
--
-- Requiere db/021 (tabla whatsapp_messages). Idempotente.
-- ============================================================

alter table tenants
  add column if not exists whatsapp_enabled boolean not null default true;

alter table tenants
  alter column whatsapp_enabled set default true;

update tenants set whatsapp_enabled = true where whatsapp_enabled is distinct from true;

comment on column tenants.whatsapp_enabled is 'Avisos de cita por WhatsApp (confirmación y recordatorio), incluidos en todos los planes. Interruptor de emergencia del admin: en false no se manda ningún WhatsApp de avisos para este negocio.';

-- Cuando la clienta contesta una confirmación al número compartido, el
-- webhook busca el último aviso enviado a ese teléfono para saber de qué
-- negocio es (lib/whatsapp/agente/ruteo.ts).
create index if not exists whatsapp_messages_to_phone_idx
  on whatsapp_messages (to_phone, created_at desc);
