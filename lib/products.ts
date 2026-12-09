import { createClient } from '@/lib/supabase/server';

// Qué productos tiene contratado un negocio.
//
// Vive en un solo lugar porque lo preguntan seis pantallas del panel,
// la página pública y los dos paneles internos. Si cada una lo
// resolviera por su cuenta, la primera que olvidara el caso "la columna
// todavía no existe" tumbaría el panel de alguien.
//
// Los dos valores por defecto son deliberados y opuestos:
//   · reservas en TRUE  — todos los negocios de hoy contrataron citas,
//     y sin la columna el panel debe comportarse como siempre.
//   · cotizaciones y facturación en FALSE — son extras que se venden
//     aparte; nadie los tiene hasta que alguien los prende.
//
// Se consulta con `select('*')` y no con la lista de columnas: un
// ambiente sin la migración más nueva debe comportarse como "ese
// producto no está contratado", no tumbar las seis pantallas que
// preguntan esto.
export type ProductosDelNegocio = {
  reservas: boolean;
  cotizaciones: boolean;
  facturacion: boolean;
  reuniones: boolean;
  copiloto: boolean;
  caja: boolean;
  lealtad: boolean;
  regresan: boolean;
  posts: boolean;
  resico: boolean;
  comisiones: boolean;
  inventario: boolean;
  /** Modo pedidos (db/064): catálogo, carrito público en /pedir y estados. */
  pedidos: boolean;
  /** Menú digital con QR (db/066): /menu, sale del catálogo de pedidos. */
  menu: boolean;
  /** /dashboard/whatsapp visible: plan Pro (para poder prenderlo) o algo ya prendido. */
  whatsapp: boolean;
  /** /dashboard/boost visible: plan Negocio o Pro (donde se prende), o ya prendido. */
  boost: boolean;
  /** Ruleta de premios con QR (db/065): en todos los planes. */
  ruleta: boolean;
};

export async function productosDe(slug: string): Promise<ProductosDelNegocio> {
  const supabase = await createClient();
  const { data } = await supabase
    .from('tenants')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  return productosDeFila(data);
}

/** Lo mismo que productosDe, sobre una fila de `tenants` que ya se tiene (el layout del panel). */
export function productosDeFila(data: Record<string, unknown> | null | undefined): ProductosDelNegocio {
  return {
    reservas: data?.reservas_enabled !== false,
    cotizaciones: data?.quotes_enabled === true,
    // Igual que cotizaciones: nadie lo tiene hasta que se vende. Y
    // con más razón, porque emite documentos fiscales a nombre del
    // negocio.
    facturacion: data?.facturacion_enabled === true,
    // Mismo criterio: extra que se vende aparte, apagado hasta que
    // alguien lo prende.
    reuniones: data?.reuniones_enabled === true,
    // Copiloto (db/040): mismo criterio, apagado hasta que se prende.
    copiloto: data?.copiloto_enabled === true,
    // Caja (db/045): mismo criterio, apagado hasta que se prende.
    caja: data?.caja_enabled === true,
    // Lealtad (db/047): mismo criterio, apagado hasta que se prende.
    lealtad: data?.lealtad_enabled === true,
    // Clientes que regresan (db/046): mismo criterio, apagado hasta que se prende.
    regresan: data?.regresan_enabled === true,
    // Posts con IA (db/048): mismo criterio, apagado hasta que se prende.
    posts: data?.posts_enabled === true,
    // Guía RESICO (db/051): mismo criterio, apagado hasta que se prende.
    resico: data?.resico_enabled === true,
    // Comisiones por empleado (db/050): mismo criterio, apagado hasta que se prende.
    comisiones: data?.comisiones_enabled === true,
    // Inventario (db/049): mismo criterio, apagado hasta que se prende.
    inventario: data?.inventario_enabled === true,
    // Pedidos (db/064): mismo criterio, apagado hasta que se prende.
    pedidos: data?.pedidos_enabled === true,
    // Menú con QR (db/066): mismo criterio, apagado hasta que se prende.
    menu: data?.menu_enabled === true,
    // WhatsApp (db/056, db/057): no es un switch único; ver whatsappVisible.
    whatsapp: whatsappVisible(data),
    // Boost de clientes (db/058): add-on de Negocio/Pro; ver boostVisible.
    boost: boostVisible(data),
    // Ruleta (db/065): la columna nace en true (todos los planes); sin la
    // migración, apagada para no enseñar una pantalla que no puede cargar.
    ruleta: data?.ruleta_enabled === true,
  };
}

/** Boost se enseña a un negocio Negocio/Pro (ahí se prende) o a uno que ya lo tiene prendido. */
export function boostVisible(t: Record<string, unknown> | null | undefined): boolean {
  return t?.plan === 'negocio' || t?.plan === 'pro' || t?.boost_vip_enabled === true || t?.boost_flojas_enabled === true;
}

/** El menú enseña WhatsApp a un negocio Pro (es donde se prende) o a uno que ya lo tiene prendido. */
export function whatsappVisible(t: Record<string, unknown> | null | undefined): boolean {
  return t?.plan === 'pro' || t?.agente_whatsapp_enabled === true || t?.cotiza_whatsapp_enabled === true;
}
