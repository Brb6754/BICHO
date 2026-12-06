-- ============================================================
-- 064 — Modo pedidos (catálogo con variantes, stock y cupo por día)
--       + plan Emprendedor ($399).
--
-- Para micronegocios que venden productos (marcas de Instagram,
-- repostería) en vez de dar citas. El cliente arma su pedido en
-- /pedir (sin cobro en línea) y el negocio lo lleva por estados:
-- nuevo → confirmado → listo → entregado (o cancelado).
--
-- Decisiones:
-- 1. Catálogo PROPIO (pedido_productos + pedido_variantes), no
--    inventario_productos: Inventario (db/049) es de Negocio/Pro y no
--    tiene fotos ni variantes; Emprendedor sí lleva stock de sus
--    productos. El stock vive en la variante y es el único stock de lo
--    que se vende por pedido. `stock` null = sin control (se hace sobre
--    pedido, p. ej. pasteles; ahí manda el cupo por día).
-- 2. El stock se descuenta al CONFIRMAR (pedido_cambiar_estado, con
--    `for update` en cada variante) y se devuelve al cancelar uno
--    confirmado. `pedido_items.descontado` guarda cuánto se descontó
--    de verdad, para devolver exactamente eso y nada más.
-- 3. Cupo por día y folio: crear_pedido toma un advisory lock por
--    negocio, así dos pedidos simultáneos no rebasan el cupo ni
--    repiten folio. Precios y nombres salen de la base, nunca del body.
-- 4. Pagado → Caja una sola vez: caja_movimientos.pedido_id con índice
--    único parcial (igual que booking_id) + `on conflict do nothing`.
-- 5. Log de WhatsApp: kinds nuevos y pedido_id (si db/021 está corrida).
--
-- Requiere db/045 (caja) para marcar pagado y db/053 (planes). Las
-- partes que tocan tablas de otras migraciones se saltan si no existen.
-- Idempotente.
-- ============================================================

alter table tenants
  add column if not exists pedidos_enabled boolean not null default false;
alter table tenants
  add column if not exists pedidos_por_dia integer
    check (pedidos_por_dia is null or pedidos_por_dia between 1 and 1000);
alter table tenants
  add column if not exists pedidos_domicilio boolean not null default false;

comment on column tenants.pedidos_enabled is 'Modo pedidos (catálogo, carrito público en /pedir, estados y stock). Módulo de Emprendedor, Negocio y Pro.';
comment on column tenants.pedidos_por_dia is 'Cupo de pedidos por fecha de entrega (sin contar cancelados). null = sin límite.';
comment on column tenants.pedidos_domicilio is '¿El negocio acepta envío a domicilio? Si no, solo "recoger".';

-- Plan Emprendedor (lib/billing/planes.ts). Solo si db/053 ya puso el check.
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'tenants_plan_check') then
    alter table tenants drop constraint tenants_plan_check;
    alter table tenants add constraint tenants_plan_check
      check (plan in ('esencial', 'emprendedor', 'negocio', 'pro'));
  end if;
end $$;

-- ------------------------------------------------------------
-- Catálogo
-- ------------------------------------------------------------
create table if not exists pedido_productos (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references tenants(id) on delete cascade,
  nombre       text not null check (char_length(nombre) between 1 and 80),
  descripcion  text not null default '' check (char_length(descripcion) <= 500),
  foto_url     text check (foto_url is null or char_length(foto_url) <= 500),
  visible      boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, tenant_id)
);
create index if not exists pedido_productos_tenant_idx on pedido_productos(tenant_id, nombre);

create table if not exists pedido_variantes (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants(id) on delete cascade,
  producto_id   uuid not null,
  -- '' = variante única ("el producto tal cual").
  nombre        text not null default '' check (char_length(nombre) <= 60),
  precio_cents  integer not null check (precio_cents between 0 and 100000000),
  stock         integer check (stock is null or stock >= 0),
  orden         smallint not null default 0,
  created_at    timestamptz not null default now(),
  -- La variante es del mismo negocio que su producto, por construcción.
  foreign key (producto_id, tenant_id) references pedido_productos(id, tenant_id) on delete cascade
);
create index if not exists pedido_variantes_producto_idx on pedido_variantes(producto_id, orden);
create index if not exists pedido_variantes_tenant_idx on pedido_variantes(tenant_id);

-- ------------------------------------------------------------
-- Pedidos
-- ------------------------------------------------------------
create table if not exists pedidos (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references tenants(id) on delete cascade,
  folio        integer not null,
  estado       text not null default 'nuevo'
                 check (estado in ('nuevo', 'confirmado', 'listo', 'entregado', 'cancelado')),
  nombre       text not null check (char_length(nombre) between 1 and 200),
  telefono     text not null check (char_length(telefono) between 1 and 40),
  email        text check (email is null or char_length(email) <= 200),
  entrega      text not null check (entrega in ('recoger', 'domicilio')),
  direccion    text not null default '' check (char_length(direccion) <= 300),
  -- Fecha deseada de entrega (día del negocio). El cupo cuenta por aquí.
  fecha        date not null,
  notas        text not null default '' check (char_length(notas) <= 500),
  total_cents  integer not null default 0 check (total_cents >= 0),
  pagado_at    timestamptz,
  metodo_pago  text check (metodo_pago in ('efectivo', 'tarjeta', 'transferencia')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (tenant_id, folio),
  constraint pedidos_domicilio_con_direccion check (entrega <> 'domicilio' or char_length(btrim(direccion)) > 0)
);
create index if not exists pedidos_tenant_fecha_idx on pedidos(tenant_id, fecha);
create index if not exists pedidos_tenant_created_idx on pedidos(tenant_id, created_at desc);

create table if not exists pedido_items (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references tenants(id) on delete cascade,
  pedido_id        uuid not null references pedidos(id) on delete cascade,
  -- Se conserva la línea aunque borren la variante: el pedido ya pasó.
  variante_id      uuid references pedido_variantes(id) on delete set null,
  -- Congelados al crear: el pedido no cambia si luego cambia el catálogo.
  producto_nombre  text not null,
  variante_nombre  text not null default '',
  cantidad         integer not null check (cantidad between 1 and 99),
  precio_cents     integer not null check (precio_cents >= 0),
  -- Cuánto stock se descontó de verdad al confirmar (0 si la variante no lleva stock).
  descontado       integer not null default 0 check (descontado >= 0),
  position         smallint not null default 0,
  unique (pedido_id, variante_id)
);
create index if not exists pedido_items_pedido_idx on pedido_items(pedido_id, position);

-- RLS por tenant_id (segunda cerradura): las Server Actions escriben con
-- service_role tras requireTenantStaff; la página pública lee el catálogo
-- en el servidor con service_role y columnas explícitas.
alter table pedido_productos enable row level security;
alter table pedido_variantes enable row level security;
alter table pedidos enable row level security;
alter table pedido_items enable row level security;

drop policy if exists pedido_productos_members_all on pedido_productos;
create policy pedido_productos_members_all on pedido_productos for all
  using (private.is_member_of_tenant(tenant_id)) with check (private.is_member_of_tenant(tenant_id));

drop policy if exists pedido_variantes_members_all on pedido_variantes;
create policy pedido_variantes_members_all on pedido_variantes for all
  using (private.is_member_of_tenant(tenant_id)) with check (private.is_member_of_tenant(tenant_id));

drop policy if exists pedidos_members_all on pedidos;
create policy pedidos_members_all on pedidos for all
  using (private.is_member_of_tenant(tenant_id)) with check (private.is_member_of_tenant(tenant_id));

drop policy if exists pedido_items_members_all on pedido_items;
create policy pedido_items_members_all on pedido_items for all
  using (private.is_member_of_tenant(tenant_id)) with check (private.is_member_of_tenant(tenant_id));

-- Caja: el cobro de un pedido entra una sola vez.
do $$
begin
  if to_regclass('public.caja_movimientos') is not null then
    alter table caja_movimientos add column if not exists pedido_id uuid references pedidos(id) on delete set null;
    create unique index if not exists caja_movimientos_pedido_uidx
      on caja_movimientos(pedido_id) where pedido_id is not null;
  end if;
end $$;

-- Log de WhatsApp (db/021): kinds de pedidos y a qué pedido fue.
do $$
begin
  if to_regclass('public.whatsapp_messages') is not null then
    alter table whatsapp_messages drop constraint if exists whatsapp_messages_kind_check;
    alter table whatsapp_messages add constraint whatsapp_messages_kind_check
      check (kind in ('confirmation', 'reminder', 'rescheduled', 'cancelled', 'pedido_recibido', 'pedido_listo'));
    alter table whatsapp_messages add column if not exists pedido_id uuid references pedidos(id) on delete set null;
  end if;
end $$;

-- ------------------------------------------------------------
-- crear_pedido: la única puerta de escritura del flujo público.
-- p_items = [{"variante_id": uuid, "cantidad": int}, ...] (ya validado
-- y sin repetidos en app/api/pedidos). Devuelve {id, folio, total_cents}.
-- Errores que lee lib/pedidos/logica.ts (mensajePedido):
--   P0001 'pedidos: sin cupo' / 'pedidos: sin stock (nombre|quedan)'
--   P0002 'pedidos: negocio sin pedidos' / 'pedidos: producto no disponible'
-- ------------------------------------------------------------
create or replace function crear_pedido(
  p_tenant     uuid,
  p_nombre     text,
  p_telefono   text,
  p_email      text,
  p_entrega    text,
  p_direccion  text,
  p_fecha      date,
  p_notas      text,
  p_items      jsonb
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_cupo     integer;
  v_ocupados integer;
  v_folio    integer;
  v_id       uuid;
  v_total    integer := 0;
  v_item     jsonb;
  v_cant     integer;
  v_var      record;
  v_pos      integer := 0;
begin
  select pedidos_por_dia into v_cupo from tenants where id = p_tenant and pedidos_enabled;
  if not found then
    raise exception 'pedidos: negocio sin pedidos' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'pedidos: productos inválidos' using errcode = '22023';
  end if;

  -- Un pedido a la vez por negocio: el conteo del cupo y el folio no se pisan.
  perform pg_advisory_xact_lock(hashtextextended('pedidos:' || p_tenant::text, 0));

  if v_cupo is not null then
    select count(*) into v_ocupados
    from pedidos where tenant_id = p_tenant and fecha = p_fecha and estado <> 'cancelado';
    if v_ocupados >= v_cupo then
      raise exception 'pedidos: sin cupo' using errcode = 'P0001';
    end if;
  end if;

  select coalesce(max(folio), 0) + 1 into v_folio from pedidos where tenant_id = p_tenant;

  insert into pedidos (tenant_id, folio, nombre, telefono, email, entrega, direccion, fecha, notas)
  values (
    p_tenant, v_folio, left(p_nombre, 200), left(p_telefono, 40), nullif(left(coalesce(p_email, ''), 200), ''),
    p_entrega, case when p_entrega = 'domicilio' then left(coalesce(p_direccion, ''), 300) else '' end,
    p_fecha, left(coalesce(p_notas, ''), 500)
  )
  returning id into v_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_cant := (v_item->>'cantidad')::integer;
    if v_cant is null or v_cant not between 1 and 99 then
      raise exception 'pedidos: cantidad inválida' using errcode = '22023';
    end if;

    select v.id, v.nombre, v.precio_cents, v.stock, p.nombre as producto
      into v_var
    from pedido_variantes v
    join pedido_productos p on p.id = v.producto_id
    where v.id = (v_item->>'variante_id')::uuid and v.tenant_id = p_tenant and p.visible;
    if not found then
      raise exception 'pedidos: producto no disponible' using errcode = 'P0002';
    end if;
    -- Aviso temprano (el stock se descuenta al confirmar, no aquí).
    if v_var.stock is not null and v_var.stock < v_cant then
      raise exception 'pedidos: sin stock (%|%)', btrim(v_var.producto || ' ' || v_var.nombre), v_var.stock using errcode = 'P0001';
    end if;

    insert into pedido_items (tenant_id, pedido_id, variante_id, producto_nombre, variante_nombre, cantidad, precio_cents, position)
    values (p_tenant, v_id, v_var.id, v_var.producto, v_var.nombre, v_cant, v_var.precio_cents, v_pos);
    v_pos := v_pos + 1;
    v_total := v_total + v_cant * v_var.precio_cents;
  end loop;

  update pedidos set total_cents = v_total where id = v_id;
  return jsonb_build_object('id', v_id, 'folio', v_folio, 'total_cents', v_total);
end;
$$;

revoke all on function crear_pedido(uuid, text, text, text, text, text, date, text, jsonb) from public, anon, authenticated;
grant execute on function crear_pedido(uuid, text, text, text, text, text, date, text, jsonb) to service_role;

-- ------------------------------------------------------------
-- pedido_cambiar_estado: transiciones (mismas que ESTADO_SIGUIENTE en
-- lib/pedidos/logica.ts) + stock. Mismo estado = no hace nada.
-- ------------------------------------------------------------
create or replace function pedido_cambiar_estado(p_tenant uuid, p_pedido uuid, p_estado text)
returns text
language plpgsql
set search_path = public
as $$
declare
  v_actual text;
  v_item   record;
  v_stock  integer;
begin
  select estado into v_actual from pedidos where id = p_pedido and tenant_id = p_tenant for update;
  if not found then
    raise exception 'pedidos: pedido no encontrado' using errcode = 'P0002';
  end if;
  if v_actual = p_estado then
    return v_actual;
  end if;
  if not (
    (v_actual = 'nuevo' and p_estado in ('confirmado', 'cancelado')) or
    (v_actual = 'confirmado' and p_estado in ('listo', 'cancelado')) or
    (v_actual = 'listo' and p_estado in ('entregado', 'cancelado'))
  ) then
    raise exception 'pedidos: cambio inválido (%>%)', v_actual, p_estado using errcode = '22023';
  end if;

  if p_estado = 'confirmado' then
    -- Orden fijo por variante: dos confirmaciones a la vez no se bloquean en cruz.
    for v_item in
      select id, variante_id, cantidad, btrim(producto_nombre || ' ' || variante_nombre) as nombre
      from pedido_items where pedido_id = p_pedido and variante_id is not null
      order by variante_id
    loop
      select stock into v_stock from pedido_variantes
      where id = v_item.variante_id and tenant_id = p_tenant for update;
      if found and v_stock is not null then
        if v_stock < v_item.cantidad then
          raise exception 'pedidos: sin stock (%|%)', v_item.nombre, v_stock using errcode = 'P0001';
        end if;
        update pedido_variantes set stock = stock - v_item.cantidad where id = v_item.variante_id;
        update pedido_items set descontado = v_item.cantidad where id = v_item.id;
      end if;
    end loop;
  elsif p_estado = 'cancelado' then
    -- Devuelve exactamente lo que se descontó (si la variante sigue llevando stock).
    update pedido_variantes v set stock = v.stock + i.descontado
    from pedido_items i
    where i.pedido_id = p_pedido and i.variante_id = v.id and i.descontado > 0
      and v.tenant_id = p_tenant and v.stock is not null;
    update pedido_items set descontado = 0 where pedido_id = p_pedido and descontado > 0;
  end if;

  update pedidos set estado = p_estado, updated_at = now() where id = p_pedido;
  return p_estado;
end;
$$;

revoke all on function pedido_cambiar_estado(uuid, uuid, text) from public, anon, authenticated;
grant execute on function pedido_cambiar_estado(uuid, uuid, text) to service_role;

-- ------------------------------------------------------------
-- pedido_marcar_pagado: una sola vez; entra a Caja en la misma
-- transacción. Devuelve true si lo marcó ahora, false si ya estaba.
-- ------------------------------------------------------------
create or replace function pedido_marcar_pagado(p_tenant uuid, p_pedido uuid, p_metodo text, p_dia date)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_folio  integer;
  v_total  integer;
  v_pagado timestamptz;
  v_estado text;
begin
  if p_metodo not in ('efectivo', 'tarjeta', 'transferencia') then
    raise exception 'pedidos: método inválido' using errcode = '22023';
  end if;
  select folio, total_cents, pagado_at, estado into v_folio, v_total, v_pagado, v_estado
  from pedidos where id = p_pedido and tenant_id = p_tenant for update;
  if not found then
    raise exception 'pedidos: pedido no encontrado' using errcode = 'P0002';
  end if;
  if v_pagado is not null then
    return false;
  end if;
  if v_estado = 'cancelado' then
    raise exception 'pedidos: pedido cancelado' using errcode = '22023';
  end if;

  update pedidos set pagado_at = now(), metodo_pago = p_metodo, updated_at = now() where id = p_pedido;

  if v_total > 0 then
    insert into caja_movimientos (tenant_id, tipo, concepto, monto_cents, metodo, dia, pedido_id)
    values (p_tenant, 'venta', 'Pedido #' || lpad(v_folio::text, 4, '0'), v_total, p_metodo, p_dia, p_pedido)
    on conflict (pedido_id) where pedido_id is not null do nothing;
  end if;
  return true;
end;
$$;

revoke all on function pedido_marcar_pagado(uuid, uuid, text, date) from public, anon, authenticated;
grant execute on function pedido_marcar_pagado(uuid, uuid, text, date) to service_role;
