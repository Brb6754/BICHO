-- ============================================================
-- 065 · Ruleta de premios con QR
--
-- El cliente escanea un QR en el mostrador → {slug}.bichomx.com/ruleta,
-- deja nombre + WhatsApp, gira y gana un premio con un código corto
-- que enseña en caja. Gancho: viene en TODOS los planes (planes.ts).
--
-- EL PREMIO LO DECIDE EL SERVIDOR (app/api/ruleta, service_role). El
-- navegador solo anima. Por eso el público NO lee ni escribe estas
-- tablas: no hay policy para anon. La página pública lee la config por
-- server con service_role.
--
-- Los premios viven como jsonb en la config (máx. 12): se editan juntos
-- y se guardan de un jalón. Cada giro CONGELA el texto del premio: si el
-- negocio lo cambia mañana, lo que se ganó ayer no cambia (mismo
-- criterio que loyalty_redemptions.reward).
--
-- El participante también queda como contacto (db/037) vía
-- resolveContact: no hay CRM aparte.
--
-- Idempotente: se puede correr dos veces.
-- ============================================================

-- Default TRUE: viene en todos los planes. Sirve para que el menú del
-- panel la enseñe solo cuando esta migración ya corrió, y para que el
-- panel interno pueda apagarla.
alter table tenants
  add column if not exists ruleta_enabled boolean not null default true;

comment on column tenants.ruleta_enabled is
  'Modulo Ruleta de premios (db/065). True por defecto: incluido en todos los planes.';

-- ── La ruleta de cada negocio ───────────────────────────────────────
-- premios: [{"id":"a1","texto":"Café gratis","peso":10,"sinPremio":false}, ...]
-- `activa` es el interruptor del dueño: apagada, /ruleta dice que no hay
-- ruleta hoy y la API no deja girar.
create table if not exists ruleta_config (
  tenant_id         uuid primary key references tenants(id) on delete cascade,
  activa            boolean not null default false,
  premios           jsonb   not null default '[]'::jsonb
                      check (jsonb_typeof(premios) = 'array' and jsonb_array_length(premios) <= 12),
  vigencia_dias     int not null default 7  check (vigencia_dias between 1 and 90),
  dias_entre_giros  int not null default 30 check (dias_entre_giros between 1 and 365),
  updated_at        timestamptz not null default now()
);

-- ── Cada giro ───────────────────────────────────────────────────────
-- "Sigue participando" también se guarda: cuenta para la regla de un
-- giro cada N días, pero no lleva código ni vigencia.
create table if not exists ruleta_giros (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references tenants(id) on delete cascade,
  -- set null: borrar la ficha del cliente no borra el premio que ganó.
  contact_id   uuid references contacts(id) on delete set null,
  nombre       text not null check (length(nombre) between 1 and 80),
  telefono     text not null check (telefono ~ '^[0-9]{10}$'),
  premio       text not null check (length(premio) between 1 and 60),
  sin_premio   boolean not null default false,
  codigo       text check (codigo is null or codigo ~ '^[A-Z0-9]{6}$'),
  vence_at     timestamptz,
  canjeado_at  timestamptz,
  canjeado_por uuid,
  created_at   timestamptz not null default now(),
  check (sin_premio = (codigo is null)),
  check (sin_premio = (vence_at is null))
);

-- El código es lo que se dicta en caja: único por negocio.
create unique index if not exists ruleta_giros_codigo_idx
  on ruleta_giros (tenant_id, codigo) where codigo is not null;
-- La regla de un giro cada N días busca el último por teléfono.
create index if not exists ruleta_giros_telefono_idx
  on ruleta_giros (tenant_id, telefono, created_at desc);
create index if not exists ruleta_giros_tenant_idx
  on ruleta_giros (tenant_id, created_at desc);

-- ── RLS ─────────────────────────────────────────────────────────────
-- Equipo del negocio: todo. Anónimo: nada (aquí hay teléfonos).
alter table ruleta_config enable row level security;
alter table ruleta_giros  enable row level security;

do $$
declare t text;
begin
  foreach t in array array['ruleta_config','ruleta_giros']
  loop
    execute format('drop policy if exists %I on %I', t || '_members_all', t);
    execute format(
      'create policy %I on %I for all using (private.is_member_of_tenant(tenant_id)) with check (private.is_member_of_tenant(tenant_id))',
      t || '_members_all', t
    );
  end loop;
end $$;
