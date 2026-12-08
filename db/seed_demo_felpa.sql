-- ============================================================
-- Demo "Felpa" — tienda de sudaderas en Modo Pedidos (db/064).
--
-- Correr a mano en el SQL Editor de Supabase. Requiere db/064 (y con
-- ella db/053) ya corridas: si no, este script se detiene con un aviso.
--
-- Idempotente por slug, mismo criterio que db/seed-demo-tenants.mjs:
-- deja el negocio exactamente como está escrito aquí. Borra y recrea su
-- catálogo (pedido_productos → pedido_variantes en cascada); los
-- pedidos que ya existan se conservan (pedido_items.variante_id queda
-- en null, igual que si el dueño borrara un producto). NO usar este
-- patrón sobre un negocio real: solo sobre slug = 'felpa'.
--
-- Igual que las demás demos: status 'trial' sin trial_ends_at (nunca se
-- pausa ni cuenta en el MRR) y SIN dueño. Para entrar a su panel, crear
-- el dueño desde /admin/tenants/<id> → "Dueño / acceso al dashboard".
--
-- Imágenes: bucket público `tenant-logos` (db/043; JPG/PNG/WebP, 2 MB
-- máx.), carpeta demo/felpa/. Súbelas ANTES o DESPUÉS de correr esto,
-- da igual: la URL es fija.
--   demo/felpa/logo.png             → tenants.logo_url
--   demo/felpa/portada.jpg          → tenants.cover_image_url
--   demo/felpa/hoodie-clasica.jpg   → Hoodie clásica
--   demo/felpa/hoodie-oversize.jpg  → Hoodie oversize
--   demo/felpa/crewneck.jpg         → Crewneck
--   demo/felpa/zip-up.jpg           → Zip-up con cierre
--   demo/felpa/hoodie-navidad.jpg   → Hoodie edición navidad
--
-- Variantes: en db/064 una variante es UN solo texto (no hay ejes
-- talla × color), así que cada combinación es una variante "Color · T".
-- Orden color por color para que los botones salgan agrupados.
-- ============================================================

do $$
declare
  -- Si el proyecto de Supabase cambia, solo cambia esta línea.
  v_img constant text := '/demo/felpa/';
  v_tenant uuid;
  v_prod   uuid;
  r        record;
  v_color  text;
  v_talla  text;
  v_orden  smallint;
begin
  if to_regclass('public.pedido_productos') is null then
    raise exception 'Falta correr db/064_pedidos.sql antes de este seed.';
  end if;

  -- ── El negocio ───────────────────────────────────────────────
  insert into tenants (slug, name, vertical, status, plan, timezone)
  values ('felpa', 'Felpa', 'general', 'trial', 'emprendedor', 'America/Mexico_City')
  on conflict (slug) do nothing;

  update tenants set
    name              = 'Felpa',
    vertical          = 'general',
    description       = 'Hoodies y crewnecks. Pide en línea y recoge, o te la llevamos a casa.',
    status            = 'trial',
    plan              = 'emprendedor',
    timezone          = 'America/Mexico_City',
    -- Grafito verdoso con acento rojo ladrillo: streetwear, sin repetir
    -- la paleta de ninguna otra demo.
    primary_color     = '#262B26',
    secondary_color   = '#151915',
    accent_color      = '#E4572E',
    -- Default de la columna a propósito: la página lo trata como "sin
    -- configurar" y calcula el papel (mixToPaper), igual que las demás demos.
    background_color  = '#F7F6F3',
    text_color        = '#1A1A1A',
    font_heading      = 'bebas',
    font_body         = 'outfit',
    page_design       = '{"typeScale":"condensed","rhythm":"compact","shape":"sharp","imageTreatment":"square","headingFont":"","upperHeadings":true}'::jsonb,
    logo_url          = v_img || 'logo.png',
    cover_image_url   = v_img || 'portada.jpg',
    -- Solo pedidos: con reservas prendido, la raíz felpa.bichomx.com
    -- abriría /reservar en vez de la tienda (app/t/[slug]/page.tsx).
    reservas_enabled  = false,
    pedidos_enabled   = true,
    pedidos_domicilio = true,
    pedidos_por_dia   = 20,
    caja_enabled      = true,
    resico_enabled    = true
  where slug = 'felpa'
  returning id into v_tenant;

  -- ── Catálogo: borrar y recrear ───────────────────────────────
  delete from pedido_productos where tenant_id = v_tenant;

  for r in
    select * from (values
      ('Hoodie clásica',
       'Corte regular, capucha con cordón y bolsa canguro.',
       'hoodie-clasica.jpg', 54900, array['Negro', 'Gris', 'Arena']),
      ('Hoodie oversize',
       'Corte holgado con hombro caído. Si te gusta justa, pide una talla menos.',
       'hoodie-oversize.jpg', 64900, array['Negro', 'Verde olivo']),
      ('Crewneck',
       'Cuello redondo, sin capucha. Puños y cintura de resorte.',
       'crewneck.jpg', 49900, array['Gris', 'Crema']),
      ('Zip-up con cierre',
       'Abierta al frente con cierre completo y capucha.',
       'zip-up.jpg', 69900, array['Negro', 'Azul marino']),
      ('Hoodie edición navidad',
       'Edición de temporada, piezas contadas.',
       'hoodie-navidad.jpg', 59900, array['Rojo'])
    ) as t(nombre, descripcion, foto, precio, colores)
  loop
    insert into pedido_productos (tenant_id, nombre, descripcion, foto_url, visible)
    values (v_tenant, r.nombre, r.descripcion, v_img || r.foto, true)
    returning id into v_prod;

    v_orden := 0;
    foreach v_color in array r.colores loop
      foreach v_talla in array array['S', 'M', 'L', 'XL'] loop
        insert into pedido_variantes (tenant_id, producto_id, nombre, precio_cents, stock, orden)
        values (
          v_tenant, v_prod, v_color || ' · ' || v_talla, r.precio,
          -- Stock modesto: más en M/L; la de navidad, contada.
          case
            when r.nombre = 'Hoodie edición navidad' then case when v_talla in ('M', 'L') then 4 else 2 end
            when v_talla in ('M', 'L') then 6
            else 3
          end,
          v_orden
        );
        v_orden := v_orden + 1;
      end loop;
    end loop;
  end loop;

  raise notice 'Felpa lista: tenant % · https://felpa.bichomx.com', v_tenant;
end $$;

-- Comprobación rápida (opcional):
-- select p.nombre, count(v.*) as variantes, sum(v.stock) as stock
-- from pedido_productos p join pedido_variantes v on v.producto_id = p.id
-- join tenants t on t.id = p.tenant_id where t.slug = 'felpa'
-- group by p.nombre order by p.nombre;
