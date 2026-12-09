-- ============================================================
-- Demo de la Ruleta de premios (db/065) en "Casa Luma" (salón,
-- slug casa-luma, sembrado por db/seed-demo-tenants.mjs).
--
-- Correr a mano en el SQL Editor de Supabase, DESPUÉS de db/065. Si
-- falta la migración o el demo, se detiene con un aviso.
--
-- Idempotente: deja la ruleta de casa-luma exactamente como está escrita
-- aquí (prendida, 6 opciones, código válido 7 días, un giro cada 30
-- días). No toca los giros que ya existan. Solo sobre slug = 'casa-luma'.
--
-- Se ve en: https://casa-luma.bichomx.com/ruleta
--           (local: http://localhost:3005/t/casa-luma/ruleta)
-- Póster:   .../ruleta/poster
-- ============================================================

do $$
declare
  v_tenant uuid;
begin
  if to_regclass('public.ruleta_config') is null then
    raise exception 'Falta correr db/065_ruleta.sql antes de este seed.';
  end if;

  select id into v_tenant from tenants where slug = 'casa-luma';
  if v_tenant is null then
    raise exception 'No existe el demo casa-luma: corre db/seed-demo-tenants.mjs primero.';
  end if;

  update tenants set ruleta_enabled = true where id = v_tenant;

  insert into ruleta_config (tenant_id, activa, premios, vigencia_dias, dias_entre_giros, updated_at)
  values (
    v_tenant,
    true,
    '[
      {"id": "ceja",     "texto": "Diseño de ceja gratis",            "peso": 10, "sinPremio": false},
      {"id": "esmalte",  "texto": "Esmaltado gratis en tu visita",    "peso": 10, "sinPremio": false},
      {"id": "color",    "texto": "10% en tu siguiente color",        "peso": 20, "sinPremio": false},
      {"id": "mascara",  "texto": "Mascarilla hidratante de regalo",  "peso": 15, "sinPremio": false},
      {"id": "corte",    "texto": "15% en tu siguiente corte",        "peso": 15, "sinPremio": false},
      {"id": "sigue",    "texto": "Sigue participando",               "peso": 30, "sinPremio": true}
    ]'::jsonb,
    7,
    30,
    now()
  )
  on conflict (tenant_id) do update set
    activa           = excluded.activa,
    premios          = excluded.premios,
    vigencia_dias    = excluded.vigencia_dias,
    dias_entre_giros = excluded.dias_entre_giros,
    updated_at       = excluded.updated_at;
end $$;
