-- ============================================================
-- 066 — Menú digital con QR para mesas (restaurantes, cafés, taquerías).
--
-- La carta pública vive en /menu ({slug}.bichomx.com/menu?mesa=5) y sale
-- del MISMO catálogo de Modo Pedidos (db/064): no hay catálogo paralelo.
-- Lo único que le faltaba a ese catálogo para ser una carta:
--   · categoria — la sección ("Desayunos", "Bebidas"). '' = sin sección.
--     El orden de las secciones es el de su primer producto creado
--     (lib/menu/logica.ts, agruparPorCategoria).
--   · agotado   — "hoy ya no hay", a mano, sin tocar el stock. También
--     lo respeta /pedir (no se ofrece) y /api/pedidos (no se acepta).
--
-- En tenants:
--   · menu_enabled — el dueño publica o apaga su carta desde
--     /dashboard/menu. Módulo de Emprendedor, Negocio y Pro (los mismos
--     planes que pedidos, lib/billing/planes.ts); el cambio de plan NUNCA
--     lo prende solo, solo lo apaga al bajar a Esencial.
--   · menu_mesas — cuántas tarjetas con QR por mesa se imprimen.
--
-- Aditiva e idempotente. RLS sin cambios: pedido_productos ya tiene su
-- policy por tenant_id (db/064) y aquí solo se agregan columnas.
-- Requiere db/064.
-- ============================================================

do $$
begin
  if to_regclass('public.pedido_productos') is null then
    raise exception 'Falta correr db/064_pedidos.sql antes de esta migración.';
  end if;
end $$;

alter table pedido_productos
  add column if not exists categoria text not null default ''
    check (char_length(categoria) <= 40);
alter table pedido_productos
  add column if not exists agotado boolean not null default false;

comment on column pedido_productos.categoria is 'Sección del menú (Desayunos, Bebidas…). Vacío = sin sección. Ver db/066.';
comment on column pedido_productos.agotado is 'Agotado por hoy, a mano. No se ofrece en /menu ni en /pedir. Ver db/066.';

alter table tenants
  add column if not exists menu_enabled boolean not null default false;
alter table tenants
  add column if not exists menu_mesas integer not null default 0
    check (menu_mesas between 0 and 200);

comment on column tenants.menu_enabled is 'Menú digital con QR (/menu). Usa el catálogo de pedidos. Módulo de Emprendedor, Negocio y Pro.';
comment on column tenants.menu_mesas is 'Número de mesas: una tarjeta con QR (/menu?mesa=N) por mesa al imprimir.';
