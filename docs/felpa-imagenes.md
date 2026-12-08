# Felpa · imágenes para la tienda demo

Negocio demo de sudaderas con **Modo Pedidos**: `felpa.bichomx.com/pedir`.
Recoger en tienda y envío a domicilio. Tallas **S / M / L / XL** en todos los productos.

## Catálogo

| Producto | Colores | Precio demo | Archivo |
|---|---|---|---|
| Hoodie clásica | Negro, Gris, Arena | $549 | `hoodie-clasica.jpg` |
| Hoodie oversize | Negro, Verde olivo | $649 | `hoodie-oversize.jpg` |
| Crewneck | Gris, Crema | $499 | `crewneck.jpg` |
| Zip-up con cierre | Negro, Azul marino | $699 | `zip-up.jpg` |
| Hoodie edición navidad | Rojo | $599 | `hoodie-navidad.jpg` |

## Imágenes y formato

| # | Archivo | Formato |
|---|---|---|
| 1 | `logo.png` | PNG con fondo transparente, unos 512 px de alto (se muestra a 56 px sobre placa blanca) |
| 2 | `portada.jpg` | Horizontal 16:9, 1600 px de ancho. Ojo: hoy solo se ve en el panel admin, no en la tienda |
| 3–7 | fotos de producto | Cuadradas 800×800, fondo liso (en la tienda se ven de unos 100 px) |

Cada archivo debe pesar **menos de 2 MB** (es el límite del bucket); mejor si queda debajo de 500 KB (JPG al 80% o WebP). Junta todo en `Descargas/felpa/` con estos nombres exactos.

## Prompts

Están en inglés porque así responden mejor los generadores de imágenes (ChatGPT, Midjourney, Ideogram, Firefly).
Todas las fotos de producto usan el **mismo bloque de estilo** para que el catálogo se vea parejo. No le quites esa parte.

**Bloque de estilo (va al final de cada foto de producto):**
> studio product photography, garment laid flat and perfectly centered, seen from directly above, soft even diffused light, subtle natural shadow, seamless warm light-gray background (#E9E6E1), no model, no text, no logos, no brand labels, no watermark, square 1:1, high detail fabric texture

### 1. `logo.png`
> Minimal wordmark logo for a Mexican streetwear sweatshirt brand called "Felpa". Lowercase rounded bold sans-serif letters that feel soft and cozy like brushed fleece, a small simple hoodie-drawstring detail integrated into the letter "f". Single flat color, deep charcoal (#1E1E1E). Flat vector, no gradients, no shadows, no mockup, isolated on a transparent background, square canvas with generous padding.

Si el generador no da fondo transparente, pídelo sobre blanco y quítale el fondo con remove.bg o con Canva.

### 2. `portada.jpg`
> Lifestyle photo of a clothing rack with neatly hung plain sweatshirts and hoodies in black, gray, sand, olive green, cream, navy and one red, inside a small bright independent shop with white walls and light wood floor, warm natural afternoon light from a window, shallow depth of field, calm and cozy mood, no people's faces, no visible brand logos, no text, wide horizontal 16:9 composition with empty space on the left for a headline.

### 3. `hoodie-clasica.jpg`
> A plain black pullover hoodie with kangaroo pocket, drawstrings and ribbed cuffs, classic regular fit, heavyweight cotton fleece, [bloque de estilo]

### 4. `hoodie-oversize.jpg`
> A plain olive green oversized pullover hoodie with dropped shoulders, wide relaxed body, kangaroo pocket and thick drawstrings, heavyweight cotton fleece, [bloque de estilo]

### 5. `crewneck.jpg`
> A plain heather gray crewneck sweatshirt with ribbed collar, cuffs and hem, classic fit, soft cotton fleece, [bloque de estilo]

### 6. `zip-up.jpg`
> A plain navy blue full-zip hoodie with a metal zipper, hood with drawstrings and two side pockets, regular fit, cotton fleece, zipper half open, [bloque de estilo]

### 7. `hoodie-navidad.jpg`
> A deep red pullover hoodie with a subtle small knitted-style white snowflake pattern band across the chest, kangaroo pocket and drawstrings, cozy holiday feel but minimal, cotton fleece, [bloque de estilo]

### Opcional: una foto por color
Usa el prompt del producto, cambia solo el color y guárdala como `producto-color.jpg`. Por ejemplo:
- `hoodie-clasica-gris.jpg`: "A plain heather gray pullover hoodie…"
- `hoodie-clasica-arena.jpg`: "A plain sand beige pullover hoodie…"
- `hoodie-oversize-negro.jpg`, `crewneck-crema.jpg`, `zip-up-negro.jpg`

## Reglas

- Que no se vea ninguna marca ni logo de otra empresa en la ropa.
- Usa fotos propias, generadas con IA o de bancos libres como Unsplash o Pexels. Nada sacado de tiendas reales.
- Si una foto sale con texto o logos raros, vuelve a generarla.

## Después

1. Sube las 7 imágenes en Supabase → **Storage** → bucket **`tenant-logos`** → carpeta **`demo/felpa/`**, con los nombres exactos de arriba. No importa si las subes antes o después del paso 2.
2. Corre `db/seed_demo_felpa.sql` en Supabase → SQL Editor. Ya está listo: crea Felpa con el plan Emprendedor, Pedidos encendido, envío a domicilio y las variantes "Color · Talla" con stock. Se puede correr más de una vez sin duplicar nada.
3. Revisamos `felpa.bichomx.com` (abre directo la tienda) y hacemos un pedido de prueba.
4. Si quieres entrar al panel de Felpa: `/admin/tenants/<id>` → "Dueño / acceso al dashboard".
