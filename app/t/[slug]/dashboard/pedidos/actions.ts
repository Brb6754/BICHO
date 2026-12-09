'use server';

import { revalidatePath } from 'next/cache';
import { requireTenantStaff } from '@/lib/auth/tenantStaff';
import { createAdminClient } from '@/lib/supabase/admin';
import { productosDe } from '@/lib/products';
import { dayKey } from '@/lib/dates/tenantTime';
import { METODOS, type Metodo } from '@/lib/caja/resumen';
import { formatFolio } from '@/lib/quotes/totals';
import { LOGO_EXT, logoFileError, sniffImageType } from '@/lib/branding/logoUpload';
import { sendPedidoWhatsApp } from '@/lib/whatsapp/send';
import { normalizarCategoria } from '@/lib/menu/logica';
import { ESTADOS, mensajePedido, validarVariantes, type EstadoPedido, type VarianteInput } from '@/lib/pedidos/logica';

// Escritura de Pedidos (db/064). Mismo patrón que inventario/actions.ts:
// requireTenantStaff (sesión + membresía en ESTE negocio), módulo prendido,
// service_role con tenant_id en cada filtro. Estado, stock y caja solo
// cambian por las funciones SQL, nunca con un update desde aquí.

type Resultado = { ok: true } | { ok: false; error: string };

// Fotos de productos en el bucket público de logos (db/043): mismas reglas
// (2 MB, JPG/PNG/WebP), sin bucket nuevo. Carpeta propia por negocio.
const BUCKET = 'tenant-logos';

async function acceso(slug: string) {
  const staff = await requireTenantStaff(slug);
  if (!(await productosDe(slug)).pedidos) throw new Error('Pedidos no está activo en este negocio.');
  return staff;
}

function listo(slug: string): Resultado {
  revalidatePath(`/t/${slug}/dashboard/pedidos`);
  return { ok: true };
}

function fallo(e: unknown): Resultado {
  return { ok: false, error: e instanceof Error ? e.message : 'No se pudo guardar.' };
}

export async function cambiarEstadoPedido(slug: string, pedidoId: string, estado: EstadoPedido): Promise<Resultado> {
  try {
    const { tenantId } = await acceso(slug);
    if (!ESTADOS.includes(estado)) return { ok: false, error: 'Estado inválido.' };
    const db = createAdminClient();
    const { error } = await db.rpc('pedido_cambiar_estado', { p_tenant: tenantId, p_pedido: pedidoId, p_estado: estado });
    if (error) {
      if (error.code !== 'P0001' && error.code !== 'P0002' && error.code !== '22023') console.error('pedido_cambiar_estado', error.message);
      return { ok: false, error: mensajePedido(error.message) };
    }

    if (estado === 'listo') {
      // Aviso "tu pedido está listo". Nunca tumba el cambio de estado.
      const [{ data: p }, { data: t }] = await Promise.all([
        db.from('pedidos').select('nombre, telefono, folio, entrega').eq('id', pedidoId).eq('tenant_id', tenantId).maybeSingle(),
        db.from('tenants').select('*').eq('id', tenantId).maybeSingle(),
      ]);
      if (p && t) {
        await sendPedidoWhatsApp({
          tenantId,
          whatsappEnabled: t.whatsapp_enabled === true,
          pedidoId,
          telefono: p.telefono,
          kind: 'pedido_listo',
          variables: [p.nombre, t.name, formatFolio(p.folio), p.entrega === 'domicilio' ? 'salir a tu domicilio' : 'que pases por él'],
        });
      }
    }
    if (estado === 'confirmado' || estado === 'cancelado') revalidatePath(`/t/${slug}/pedir`);
    return listo(slug);
  } catch (e) {
    return fallo(e);
  }
}

export async function marcarPedidoPagado(slug: string, pedidoId: string, metodo: Metodo): Promise<Resultado> {
  try {
    const { tenantId, timezone } = await acceso(slug);
    if (!METODOS.includes(metodo)) return { ok: false, error: 'Elige cómo te pagaron.' };
    const { error } = await createAdminClient().rpc('pedido_marcar_pagado', {
      p_tenant: tenantId,
      p_pedido: pedidoId,
      p_metodo: metodo,
      p_dia: dayKey(new Date(), timezone),
    });
    if (error) {
      console.error('pedido_marcar_pagado', error.code, error.message);
      return { ok: false, error: mensajePedido(error.message) };
    }
    revalidatePath(`/t/${slug}/dashboard/caja`);
    return listo(slug);
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Crea o edita un producto con sus variantes. FormData porque trae la foto.
 * Campos: id?, nombre, descripcion, visible ("on"), variantes (JSON de
 * VarianteInput[]), foto (File), quitarFoto ("1").
 */
export async function guardarProductoPedido(slug: string, form: FormData): Promise<Resultado> {
  try {
    const { tenantId } = await acceso(slug);
    const id = String(form.get('id') ?? '') || null;
    const nombre = String(form.get('nombre') ?? '').trim().slice(0, 80);
    if (!nombre) return { ok: false, error: 'Escribe el nombre del producto.' };
    const descripcion = String(form.get('descripcion') ?? '').trim().slice(0, 500);
    const visible = form.get('visible') === 'on';

    let crudas: VarianteInput[];
    try {
      crudas = JSON.parse(String(form.get('variantes') ?? '[]'));
    } catch {
      return { ok: false, error: 'Revisa los precios.' };
    }
    const v = validarVariantes(crudas);
    if (!v.ok) return v;

    const db = createAdminClient();
    const fila: Record<string, unknown> = { nombre, descripcion, visible, updated_at: new Date().toISOString() };
    // Sección y agotado (db/066) aparte: sin la migración se reintenta sin ellas (42703).
    const menu = { categoria: normalizarCategoria(form.get('categoria')), agotado: form.get('agotado') === 'on' };

    const foto = form.get('foto');
    if (foto instanceof File && foto.size > 0) {
      const err = logoFileError(foto);
      if (err) return { ok: false, error: err.replace('El logo', 'La foto').replace('el logo', 'la foto') };
      const bytes = new Uint8Array(await foto.arrayBuffer());
      // El tipo real por sus bytes: un SVG/HTML renombrado no entra a un bucket público.
      const type = sniffImageType(bytes);
      if (!type) return { ok: false, error: 'Sube la foto en JPG, PNG o WebP.' };
      const storage = db.storage.from(BUCKET);
      const path = `${tenantId}/pedidos/${Date.now()}.${LOGO_EXT[type]}`;
      const { error: upErr } = await storage.upload(path, bytes, { contentType: type, upsert: false });
      if (upErr) {
        console.error('guardarProductoPedido: upload', upErr.message);
        return { ok: false, error: 'No se pudo subir la foto. Intenta de nuevo en un momento.' };
      }
      fila.foto_url = storage.getPublicUrl(path).data.publicUrl;
    } else if (form.get('quitarFoto') === '1') {
      fila.foto_url = null;
    }

    let productoId = id;
    if (id) {
      const actualizar = (f: Record<string, unknown>) => db.from('pedido_productos').update(f).eq('id', id).eq('tenant_id', tenantId).select('id');
      let { data, error } = await actualizar({ ...fila, ...menu });
      if (error?.code === '42703') ({ data, error } = await actualizar(fila));
      if (error) throw new Error('No se pudo guardar el producto.');
      if (!data?.length) return { ok: false, error: 'Ese producto ya no existe.' };
    } else {
      const crear = (f: Record<string, unknown>) => db.from('pedido_productos').insert({ ...f, tenant_id: tenantId }).select('id').single();
      let { data, error } = await crear({ ...fila, ...menu });
      if (error?.code === '42703') ({ data, error } = await crear(fila));
      if (error || !data) throw new Error('No se pudo guardar el producto.');
      productoId = data.id as string;
    }

    // Variantes: las que ya no vienen se borran; las que vienen se actualizan o crean.
    const { data: actuales } = await db.from('pedido_variantes').select('id').eq('producto_id', productoId).eq('tenant_id', tenantId);
    const actualesIds = new Set((actuales ?? []).map((x) => x.id as string));
    const quedan = new Set(v.variantes.flatMap((x) => (x.id && actualesIds.has(x.id) ? [x.id] : [])));
    const borrar = [...actualesIds].filter((x) => !quedan.has(x));
    if (borrar.length) {
      const { error } = await db.from('pedido_variantes').delete().in('id', borrar).eq('tenant_id', tenantId);
      if (error) throw new Error('No se pudieron quitar las opciones viejas.');
    }

    for (const [orden, x] of v.variantes.entries()) {
      const base = { nombre: x.nombre, precio_cents: x.precioCents, orden };
      if (x.id && actualesIds.has(x.id)) {
        const { error } = await db.from('pedido_variantes').update(base).eq('id', x.id).eq('tenant_id', tenantId);
        if (error) throw new Error('No se pudo guardar una opción.');
        if (x.stock !== (x.stockOriginal ?? null)) {
          // Solo si nadie lo movió mientras editabas (una confirmación descuenta stock).
          let q = db.from('pedido_variantes').update({ stock: x.stock }).eq('id', x.id).eq('tenant_id', tenantId);
          q = x.stockOriginal == null ? q.is('stock', null) : q.eq('stock', x.stockOriginal);
          const { data, error: e2 } = await q.select('id');
          if (e2) throw new Error('No se pudo guardar el stock.');
          if (!data?.length) {
            return { ok: false, error: `El stock${x.nombre ? ` de ${x.nombre}` : ''} cambió mientras editabas (se confirmó un pedido). Cierra, revisa y vuelve a intentarlo.` };
          }
        }
      } else {
        const { error } = await db
          .from('pedido_variantes')
          .insert({ ...base, stock: x.stock, tenant_id: tenantId, producto_id: productoId });
        if (error) throw new Error('No se pudo guardar una opción.');
      }
    }

    revalidatePath(`/t/${slug}/pedir`);
    revalidatePath(`/t/${slug}/menu`);
    return listo(slug);
  } catch (e) {
    return fallo(e);
  }
}

export async function borrarProductoPedido(slug: string, productoId: string): Promise<Resultado> {
  try {
    const { tenantId } = await acceso(slug);
    // Variantes en cascada; las líneas de pedidos viejos conservan su nombre y precio (db/064).
    const { error } = await createAdminClient().from('pedido_productos').delete().eq('id', productoId).eq('tenant_id', tenantId);
    if (error) throw new Error('No se pudo borrar el producto.');
    revalidatePath(`/t/${slug}/pedir`);
    revalidatePath(`/t/${slug}/menu`);
    return listo(slug);
  } catch (e) {
    return fallo(e);
  }
}

export async function guardarAjustesPedidos(
  slug: string,
  input: { cupo: string; domicilio: boolean; citas: boolean }
): Promise<Resultado> {
  try {
    const { tenantId, role } = await acceso(slug);
    if (role !== 'owner') return { ok: false, error: 'Solo el dueño puede cambiar los ajustes.' };
    const texto = (input.cupo ?? '').trim();
    let cupo: number | null = null;
    if (texto) {
      if (!/^\d+$/.test(texto) || Number(texto) < 1 || Number(texto) > 1000) {
        return { ok: false, error: 'El cupo es un número de 1 a 1000, o déjalo vacío para no tener límite.' };
      }
      cupo = Number(texto);
    }
    const { error } = await createAdminClient()
      .from('tenants')
      .update({ pedidos_por_dia: cupo, pedidos_domicilio: input.domicilio === true, reservas_enabled: input.citas === true })
      .eq('id', tenantId);
    if (error) throw new Error('No se pudieron guardar los ajustes.');
    revalidatePath(`/t/${slug}/dashboard`, 'layout');
    revalidatePath(`/t/${slug}/pedir`);
    revalidatePath(`/t/${slug}`);
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}
