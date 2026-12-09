-- ============================================================
-- Demo "Comal y Canela" — café y fonda de desayunos en Durango, con
-- Menú digital con QR (db/066) sobre su catálogo de Modo Pedidos (db/064).
--
-- Correr a mano en el SQL Editor de Supabase. Requiere db/064 y db/066
-- ya corridas: si no, este script se detiene con un aviso.
--
-- Idempotente por slug, mismo criterio que db/seed_demo_felpa.sql: deja
-- el negocio exactamente como está escrito aquí. Borra y recrea su
-- catálogo (pedido_productos → pedido_variantes en cascada); los pedidos
-- que ya existan se conservan. NO usar este patrón sobre un negocio
-- real: solo sobre slug = 'comal-y-canela'.
--
-- Igual que las demás demos: status 'trial' sin trial_ends_at (nunca se
-- pausa ni cuenta en el MRR) y SIN dueño. Para entrar a su panel, crear
-- el dueño desde /admin/tenants/<id> → "Dueño / acceso al dashboard".
--
-- Sin fotos ni logo a propósito: la mayoría de las fondas no tendrá, y el
-- menú tiene que lucir igual así. Nombre inventado, no es un negocio real.
--
-- Menú:  https://comal-y-canela.bichomx.com/menu?mesa=5
-- Pedir: https://comal-y-canela.bichomx.com/pedir
-- ============================================================

do $$
declare
  v_tenant uuid;
  v_prod   uuid;
  v_i      integer := 0;
  v_orden  smallint;
  r        record;
  v        jsonb;
begin
  if to_regclass('public.pedido_productos') is null then
    raise exception 'Falta correr db/064_pedidos.sql antes de este seed.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'pedido_productos' and column_name = 'categoria'
  ) then
    raise exception 'Falta correr db/066_menu.sql antes de este seed.';
  end if;

  -- ── El negocio ───────────────────────────────────────────────
  insert into tenants (slug, name, vertical, status, plan, timezone)
  values ('comal-y-canela', 'Comal y Canela', 'restaurante', 'trial', 'emprendedor', 'America/Monterrey')
  on conflict (slug) do nothing;

  update tenants set
    name              = 'Comal y Canela',
    vertical          = 'restaurante',
    description       = 'Desayunos, gorditas y café de olla en el centro de Durango.',
    status            = 'trial',
    plan              = 'emprendedor',
    -- Durango está en la zona de America/Monterrey.
    timezone          = 'America/Monterrey',
    -- Barro con acento cempasúchil: cocina de comal, sin repetir la
    -- paleta de ninguna otra demo.
    primary_color     = '#7B3A1E',
    secondary_color   = '#4A2010',
    accent_color      = '#E0A43A',
    -- Default de la columna a propósito: la página calcula el papel con
    -- tinte del negocio (mixToPaper), igual que las demás demos.
    background_color  = '#F7F6F3',
    text_color        = '#1A1A1A',
    font_heading      = 'fraunces',
    font_body         = 'outfit',
    page_design       = '{"typeScale":"editorial","rhythm":"balanced","shape":"soft","imageTreatment":"soft","headingFont":"","upperHeadings":false}'::jsonb,
    logo_url          = null,
    cover_image_url   = null,
    -- Sin citas: la raíz del negocio abre /pedir (app/t/[slug]/page.tsx).
    reservas_enabled  = false,
    pedidos_enabled   = true,
    pedidos_domicilio = false,
    pedidos_por_dia   = null,
    caja_enabled      = true,
    resico_enabled    = true,
    menu_enabled      = true,
    menu_mesas        = 8
  where slug = 'comal-y-canela'
  returning id into v_tenant;

  -- ── Catálogo: borrar y recrear ───────────────────────────────
  delete from pedido_productos where tenant_id = v_tenant;

  -- variantes: [[nombre, precio_cents], ...]; '' = precio único.
  -- El orden de las secciones en el menú es el de su primer producto
  -- creado (created_at), por eso cada insert va un microsegundo después.
  for r in
    select * from (values
      ('Desayunos', 'Chilaquiles', 'Rojos o verdes, con crema, queso fresco y frijoles.', false,
       '[["Sencillos", 9500], ["Con huevo", 11500], ["Con pollo", 12000]]'),
      ('Desayunos', 'Huevos al gusto', 'Revueltos, estrellados o a la mexicana. Con frijoles y tortillas.', false,
       '[["", 8900]]'),
      ('Desayunos', 'Enchiladas de queso menonita', 'Tres piezas en salsa de chile colorado.', false,
       '[["", 11500]]'),
      ('Desayunos', 'Molletes', 'Bolillo con frijoles y queso gratinado, con pico de gallo.', false,
       '[["", 7500]]'),
      ('Desayunos', 'Hot cakes con cajeta', 'Tres piezas con mantequilla.', false,
       '[["", 7900]]'),

      ('Gorditas y antojitos', 'Gorditas', 'De maíz, hechas al comal.', false,
       '[["Asado rojo", 3200], ["Chicharrón prensado", 3200], ["Rajas con queso", 3200], ["Frijol con queso", 3200]]'),
      ('Gorditas y antojitos', 'Caldillo duranguense', 'Carne seca, chile pasado y papa. Con tortillas.', false,
       '[["", 12900]]'),
      ('Gorditas y antojitos', 'Quesadillas de queso menonita', 'Dos piezas en tortilla de harina.', false,
       '[["", 6800]]'),
      ('Gorditas y antojitos', 'Burrito de discada', 'Tortilla de harina grande, con frijoles.', false,
       '[["", 8500]]'),

      ('Bebidas', 'Café de olla', 'Con canela y piloncillo.', false,
       '[["Chico", 3500], ["Grande", 4500]]'),
      ('Bebidas', 'Café americano', 'Recién hecho.', false,
       '[["", 3800]]'),
      ('Bebidas', 'Capuchino', 'Leche entera o deslactosada.', false,
       '[["", 5500]]'),
      ('Bebidas', 'Chocolate de metate', 'Caliente, con leche o con agua.', false,
       '[["", 5200]]'),
      ('Bebidas', 'Agua fresca del día', 'Pregunta el sabor de hoy.', false,
       '[["Medio litro", 3000], ["Litro", 4500]]'),
      ('Bebidas', 'Jugo de naranja', 'Exprimido al momento.', false,
       '[["Chico", 3800], ["Grande", 5200]]'),

      ('Postres', 'Ate de membrillo con queso', 'Ate casero con queso menonita.', false,
       '[["", 5500]]'),
      ('Postres', 'Pay de nuez', 'Rebanada, con nuez de la región.', true,
       '[["", 6500]]'),
      ('Postres', 'Flan napolitano', 'Con caramelo.', false,
       '[["", 5500]]'),
      ('Postres', 'Pan dulce', 'Del día, pieza.', false,
       '[["Concha", 1800], ["Cuerno", 1800], ["Oreja", 1800]]'),

      ('Para llevar a casa', 'Café molido de la casa', 'Bolsa de 250 g, tueste medio.', false,
       '[["", 16500]]'),
      ('Para llevar a casa', 'Docena de gorditas', 'Surtidas o de un solo guiso. Pídelas con tiempo.', false,
       '[["", 36000]]')
    ) as t(categoria, nombre, descripcion, agotado, variantes)
  loop
    insert into pedido_productos (tenant_id, nombre, descripcion, foto_url, visible, categoria, agotado, created_at, updated_at)
    values (v_tenant, r.nombre, r.descripcion, null, true, r.categoria, r.agotado,
            now() + make_interval(secs => v_i * 0.001), now())
    returning id into v_prod;
    v_i := v_i + 1;

    v_orden := 0;
    for v in select value from jsonb_array_elements(r.variantes::jsonb) loop
      insert into pedido_variantes (tenant_id, producto_id, nombre, precio_cents, stock, orden)
      values (v_tenant, v_prod, v->>0, (v->>1)::integer, null, v_orden);
      v_orden := v_orden + 1;
    end loop;
  end loop;

  raise notice 'Comal y Canela lista: tenant % · https://comal-y-canela.bichomx.com/menu?mesa=5', v_tenant;
end $$;

-- Comprobación rápida (opcional):
-- select p.categoria, p.nombre, p.agotado, count(v.*) as opciones, min(v.precio_cents) / 100 as desde
-- from pedido_productos p join pedido_variantes v on v.producto_id = p.id
-- join tenants t on t.id = p.tenant_id where t.slug = 'comal-y-canela'
-- group by p.categoria, p.nombre, p.agotado, p.created_at order by p.created_at;
