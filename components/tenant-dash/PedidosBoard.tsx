'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImageOff, MessageCircle, Package, Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Chip, FiltroChips, type TonoChip } from '@/components/tenant-dash/dinero/Visual';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/tenant-dash/PageHeader';
import { FormField } from '@/components/tenant-dash/ui/FormField';
import { CopyLinkButton } from '@/components/tenant-dash/CopyLinkButton';
import { toast } from '@/components/tenant-dash/ui/Toast';
import { dayLabel } from '@/lib/dates/tenantTime';
import { METODOS, formatoPesos, type Metodo } from '@/lib/caja/resumen';
import { formatFolio } from '@/lib/quotes/totals';
import { toE164Mx } from '@/lib/whatsapp/phone';
import { ESTADO_LABEL, nombreLinea, siguientePaso, type EstadoPedido } from '@/lib/pedidos/logica';
import type { AjustesPedidos, PedidoPanel, ProductoPanel } from '@/lib/pedidos/datos';
import {
  borrarProductoPedido,
  cambiarEstadoPedido,
  guardarAjustesPedidos,
  guardarProductoPedido,
  marcarPedidoPagado,
} from '@/app/t/[slug]/dashboard/pedidos/actions';

// PEDIDOS (db/064): lo que llegó, en qué va cada uno, el catálogo y los
// ajustes. Celular primero: los pedidos activos arriba, un toque abre el
// detalle con el siguiente paso como botón grande.

type Res = { ok: true } | { ok: false; error: string };
type Vista = 'pedidos' | 'catalogo' | 'ajustes';
type Filtro = 'activos' | EstadoPedido;

const TONO: Record<EstadoPedido, TonoChip> = {
  nuevo: 'info',
  confirmado: 'primary',
  listo: 'success',
  entregado: 'muted',
  cancelado: 'error',
};
const PASO_LABEL: Partial<Record<EstadoPedido, string>> = {
  confirmado: 'Confirmar pedido',
  listo: 'Ya está listo',
  entregado: 'Marcar entregado',
};
const METODO_LABEL: Record<Metodo, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
const ACTIVO = (e: EstadoPedido) => e === 'nuevo' || e === 'confirmado' || e === 'listo';

function fechaCorta(key: string, hoy: string): string {
  const l = dayLabel(key, new Date(`${hoy}T12:00:00Z`), 'UTC');
  return l.charAt(0).toUpperCase() + l.slice(1);
}

function useCorrer(onDone?: () => void) {
  const router = useRouter();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function correr(accion: () => Promise<Res>, ok: string) {
    setGuardando(true);
    setError(null);
    const r = await accion();
    setGuardando(false);
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    toast(ok);
    router.refresh();
    onDone?.();
    return true;
  }
  return { guardando, error, correr };
}

function AvisoError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl bg-error-soft px-4 py-3 text-sm text-error">
      {error}
    </p>
  );
}

export function PedidosBoard({
  slug,
  hoy,
  pedidos,
  productos,
  ajustes,
  linkPublico,
  esDueno,
}: {
  slug: string;
  hoy: string;
  pedidos: PedidoPanel[];
  productos: ProductoPanel[];
  ajustes: AjustesPedidos;
  linkPublico: string;
  esDueno: boolean;
}) {
  const [vista, setVista] = useState<Vista>(productos.length === 0 ? 'catalogo' : 'pedidos');
  const [filtro, setFiltro] = useState<Filtro>('activos');
  const [abierto, setAbierto] = useState<string | null>(null);
  const [editando, setEditando] = useState<ProductoPanel | 'nuevo' | null>(null);

  const cuenta = (f: Filtro) => pedidos.filter((p) => (f === 'activos' ? ACTIVO(p.estado) : p.estado === f)).length;
  const visibles = pedidos
    .filter((p) => (filtro === 'activos' ? ACTIVO(p.estado) : p.estado === filtro))
    // Activos: por fecha de entrega, lo más próximo primero.
    .sort((a, b) => (filtro === 'activos' ? a.fecha.localeCompare(b.fecha) || a.folio - b.folio : 0));
  const pedido = pedidos.find((p) => p.id === abierto) ?? null;
  const deHoy = pedidos.filter((p) => p.fecha === hoy && p.estado !== 'cancelado').length;

  return (
    <div>
      <PageHeader
        title="Pedidos"
        description={
          ajustes.cupo ? `Hoy llevas ${deHoy} de ${ajustes.cupo} pedidos.` : 'Lo que te piden, en qué va cada pedido y tu catálogo.'
        }
        action={<CopyLinkButton url={linkPublico} label="Copiar enlace de pedidos" />}
      />

      <div role="tablist" aria-label="Secciones de pedidos" className="mt-4 inline-flex rounded-2xl bg-ink/[0.05] p-1">
        {(
          [
            ['pedidos', 'Pedidos'],
            ['catalogo', 'Catálogo'],
            ['ajustes', 'Ajustes'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={vista === id}
            onClick={() => setVista(id)}
            className={`min-h-11 rounded-xl px-4 text-[15px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
              vista === id ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {vista === 'pedidos' && (
        <section className="mt-6">
          <FiltroChips<Filtro>
            label="Filtrar pedidos"
            valor={filtro}
            onChange={setFiltro}
            opciones={(['activos', 'nuevo', 'confirmado', 'listo', 'entregado', 'cancelado'] as Filtro[]).map((f) => ({
              id: f,
              label: f === 'activos' ? 'Por atender' : ESTADO_LABEL[f],
              cuenta: cuenta(f),
            }))}
          />
          {visibles.length === 0 ? (
            <div className="mt-4 rounded-3xl bg-surface ring-1 ring-border">
              <EmptyState
                icon={ShoppingBag}
                title={pedidos.length === 0 ? 'Todavía no te llegan pedidos' : 'Nada por aquí'}
                description={
                  pedidos.length === 0
                    ? 'Comparte tu enlace de pedidos en tu Instagram o por WhatsApp. Cada pedido nuevo aparece aquí.'
                    : 'No hay pedidos en este estado.'
                }
                action={pedidos.length === 0 ? <CopyLinkButton url={linkPublico} label="Copiar enlace de pedidos" /> : undefined}
              />
            </div>
          ) : (
            <ul className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
              {visibles.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setAbierto(p.id)}
                    className="flex w-full flex-col gap-2 rounded-3xl bg-surface p-4 text-left ring-1 ring-border transition hover:ring-ink/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[17px] font-semibold text-ink">
                          #{formatFolio(p.folio)} · {p.nombre}
                        </p>
                        <p className="mt-0.5 text-[13px] text-muted">
                          {fechaCorta(p.fecha, hoy)} · {p.entrega === 'domicilio' ? 'A domicilio' : 'Recoge'}
                        </p>
                      </div>
                      <Chip tono={TONO[p.estado]}>{ESTADO_LABEL[p.estado]}</Chip>
                    </div>
                    <p className="line-clamp-2 text-sm text-muted">
                      {p.items.map((i) => `${i.cantidad} × ${nombreLinea(i.producto, i.variante)}`).join(', ')}
                    </p>
                    <div className="flex items-center justify-between">
                      <span className="text-[17px] font-semibold tabular-nums text-ink">{formatoPesos(p.totalCents)}</span>
                      <span className={`text-[13px] font-medium ${p.pagado ? 'text-success' : 'text-muted'}`}>{p.pagado ? 'Pagado' : 'Sin pagar'}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {vista === 'catalogo' && (
        <section className="mt-6">
          {productos.length === 0 ? (
            <div className="rounded-3xl bg-surface ring-1 ring-border">
              <EmptyState
                icon={Package}
                title="Agrega tu primer producto"
                description="Ponle foto, precio y, si quieres, opciones como tallas o sabores, cada una con su stock."
                why="Lo que agregues aquí es lo que tus clientes pueden pedir en tu enlace."
                action={
                  <Button type="button" onClick={() => setEditando('nuevo')} className="min-h-11">
                    <Plus className="h-4 w-4" aria-hidden="true" /> Agregar producto
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              <Button type="button" onClick={() => setEditando('nuevo')} className="min-h-11">
                <Plus className="h-4 w-4" aria-hidden="true" /> Producto nuevo
              </Button>
              <ul className="mt-4 divide-y divide-border overflow-hidden rounded-3xl bg-surface ring-1 ring-border">
                {productos.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setEditando(p)}
                      className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-ink/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
                    >
                      {p.fotoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.fotoUrl} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-ink/[0.05] text-muted">
                          <ImageOff className="h-5 w-5" aria-hidden="true" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold text-ink">{p.nombre}</p>
                        <p className="mt-0.5 truncate text-[13px] text-muted">
                          {p.variantes
                            .map((v) => `${v.nombre ? `${v.nombre} ` : ''}${formatoPesos(v.precioCents)}${v.stock == null ? '' : ` · ${v.stock === 0 ? 'agotado' : `${v.stock} en stock`}`}`)
                            .join(' · ')}
                        </p>
                      </div>
                      {p.agotado && <Chip tono="muted">Agotado</Chip>}
                      {!p.visible && <Chip tono="muted">Oculto</Chip>}
                      <Pencil className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {vista === 'ajustes' && <FormAjustes slug={slug} ajustes={ajustes} esDueno={esDueno} />}

      {pedido && <DetallePedido slug={slug} hoy={hoy} p={pedido} onClose={() => setAbierto(null)} />}
      {editando && (
        <FormProducto
          slug={slug}
          producto={editando === 'nuevo' ? null : editando}
          categorias={[...new Set(productos.map((p) => p.categoria).filter(Boolean))]}
          onClose={() => setEditando(null)}
        />
      )}
    </div>
  );
}

function DetallePedido({ slug, hoy, p, onClose }: { slug: string; hoy: string; p: PedidoPanel; onClose: () => void }) {
  const { guardando, error, correr } = useCorrer();
  const [metodo, setMetodo] = useState<Metodo>('efectivo');
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const paso = siguientePaso(p.estado);
  const wa = toE164Mx(p.telefono);

  return (
    <Modal open onClose={onClose} title={`Pedido #${formatFolio(p.folio)}`} size="lg">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tono={TONO[p.estado]}>{ESTADO_LABEL[p.estado]}</Chip>
          <Chip tono={p.pagado ? 'success' : 'warning'}>
            {p.pagado ? `Pagado${p.metodoPago ? ` · ${METODO_LABEL[p.metodoPago as Metodo] ?? p.metodoPago}` : ''}` : 'Sin pagar'}
          </Chip>
        </div>

        <dl className="grid grid-cols-1 gap-3 text-[15px] sm:grid-cols-2">
          <div>
            <dt className="text-[13px] text-muted">Cliente</dt>
            <dd className="text-ink">{p.nombre}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Teléfono</dt>
            <dd className="flex items-center gap-2 text-ink">
              <span className="tabular-nums">{p.telefono}</span>
              {wa && (
                <a
                  href={`https://wa.me/${wa}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-ink underline decoration-ink/30 underline-offset-4"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
                </a>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Para</dt>
            <dd className="text-ink">
              {fechaCorta(p.fecha, hoy)} · {p.entrega === 'domicilio' ? 'A domicilio' : 'Pasa a recoger'}
            </dd>
          </div>
          {p.email && (
            <div>
              <dt className="text-[13px] text-muted">Correo</dt>
              <dd className="break-all text-ink">{p.email}</dd>
            </div>
          )}
          {p.direccion && (
            <div className="sm:col-span-2">
              <dt className="text-[13px] text-muted">Dirección</dt>
              <dd className="text-ink">{p.direccion}</dd>
            </div>
          )}
          {p.notas && (
            <div className="sm:col-span-2">
              <dt className="text-[13px] text-muted">Notas</dt>
              <dd className="whitespace-pre-line text-ink">{p.notas}</dd>
            </div>
          )}
        </dl>

        <div>
          <ul className="divide-y divide-border rounded-2xl ring-1 ring-border">
            {p.items.map((i, n) => (
              <li key={n} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[15px]">
                <span className="text-ink">
                  {i.cantidad} × {nombreLinea(i.producto, i.variante)}
                </span>
                <span className="tabular-nums text-ink">{formatoPesos(i.cantidad * i.precioCents)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between px-1 text-[17px] font-semibold text-ink">
            <span>Total</span>
            <span className="tabular-nums">{formatoPesos(p.totalCents)}</span>
          </p>
        </div>

        <AvisoError error={error} />

        {paso && (
          <Button
            type="button"
            className="min-h-12 w-full"
            isLoading={guardando}
            onClick={() => correr(() => cambiarEstadoPedido(slug, p.id, paso), `Pedido #${formatFolio(p.folio)}: ${ESTADO_LABEL[paso].toLowerCase()}`)}
          >
            {PASO_LABEL[paso]}
          </Button>
        )}
        {paso === 'confirmado' && <p className="-mt-3 text-center text-[13px] text-muted">Al confirmar se descuenta del stock.</p>}
        {paso === 'listo' && <p className="-mt-3 text-center text-[13px] text-muted">Le avisamos a tu cliente por WhatsApp.</p>}

        {!p.pagado && p.estado !== 'cancelado' && (
          <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-ink/[0.03] p-3">
            <FormField label="¿Cómo te pagó?" className="min-w-40 flex-1">
              <Select value={metodo} onChange={(e) => setMetodo(e.target.value as Metodo)} className="w-full">
                {METODOS.map((m) => (
                  <option key={m} value={m}>
                    {METODO_LABEL[m]}
                  </option>
                ))}
              </Select>
            </FormField>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={guardando}
              onClick={() => correr(() => marcarPedidoPagado(slug, p.id, metodo), 'Pago anotado en tu caja')}
            >
              Ya me pagó
            </Button>
          </div>
        )}

        {p.estado !== 'entregado' && p.estado !== 'cancelado' && (
          <div className="flex flex-wrap items-center gap-2">
            {confirmarCancelar ? (
              <>
                <span className="text-sm text-ink">
                  ¿Cancelar este pedido?{p.estado !== 'nuevo' ? ' Lo descontado vuelve a tu stock.' : ''}
                </span>
                <Button
                  type="button"
                  variant="danger"
                  className="min-h-11"
                  disabled={guardando}
                  onClick={() => correr(() => cambiarEstadoPedido(slug, p.id, 'cancelado'), 'Pedido cancelado')}
                >
                  Sí, cancelar
                </Button>
                <Button type="button" variant="ghost" className="min-h-11" onClick={() => setConfirmarCancelar(false)}>
                  No
                </Button>
              </>
            ) : (
              <Button type="button" variant="danger" className="min-h-11" onClick={() => setConfirmarCancelar(true)}>
                Cancelar pedido
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

type FilaVariante = { key: number; id?: string; nombre: string; precio: string; stock: string; stockOriginal: number | null };

function FormProducto({ slug, producto, categorias, onClose }: { slug: string; producto: ProductoPanel | null; categorias: string[]; onClose: () => void }) {
  const { guardando, error, correr } = useCorrer(onClose);
  const [nombre, setNombre] = useState(producto?.nombre ?? '');
  const [descripcion, setDescripcion] = useState(producto?.descripcion ?? '');
  const [visible, setVisible] = useState(producto?.visible ?? true);
  const [categoria, setCategoria] = useState(producto?.categoria ?? '');
  const [agotado, setAgotado] = useState(producto?.agotado ?? false);
  const [foto, setFoto] = useState<File | null>(null);
  const [quitarFoto, setQuitarFoto] = useState(false);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const [filas, setFilas] = useState<FilaVariante[]>(() =>
    producto?.variantes.length
      ? producto.variantes.map((v, i) => ({
          key: i,
          id: v.id,
          nombre: v.nombre,
          precio: String(v.precioCents / 100),
          stock: v.stock == null ? '' : String(v.stock),
          stockOriginal: v.stock,
        }))
      : [{ key: 0, nombre: '', precio: '', stock: '', stockOriginal: null }]
  );
  const cambiar = (key: number, campo: 'nombre' | 'precio' | 'stock', valor: string) =>
    setFilas((fs) => fs.map((f) => (f.key === key ? { ...f, [campo]: valor } : f)));
  const variasOpciones = filas.length > 1;

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    if (producto) fd.set('id', producto.id);
    fd.set('nombre', nombre);
    fd.set('descripcion', descripcion);
    if (visible) fd.set('visible', 'on');
    fd.set('categoria', categoria);
    if (agotado) fd.set('agotado', 'on');
    if (foto) fd.set('foto', foto);
    if (quitarFoto) fd.set('quitarFoto', '1');
    fd.set('variantes', JSON.stringify(filas.map(({ id, nombre, precio, stock, stockOriginal }) => ({ id, nombre, precio, stock, stockOriginal }))));
    correr(() => guardarProductoPedido(slug, fd), producto ? 'Cambios guardados' : 'Producto agregado');
  }

  const fotoActual = !quitarFoto && producto?.fotoUrl;
  const previa = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto]);

  return (
    <Modal open onClose={onClose} title={producto ? `Editar ${producto.nombre}` : 'Producto nuevo'} size="lg">
      <form onSubmit={guardar} className="flex flex-col gap-4">
        <FormField label="¿Cómo se llama?">
          <Input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} placeholder="Ej. Pastel de chocolate, playera básica" className="w-full" required autoFocus />
        </FormField>
        <FormField label="Descripción" optional hint="Qué lleva, de qué tamaño es, para cuántas personas.">
          <textarea
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            maxLength={500}
            rows={3}
            className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        </FormField>

        <FormField label="Sección" optional hint="Para agrupar tu menú: Desayunos, Bebidas, Postres.">
          <Input value={categoria} onChange={(e) => setCategoria(e.target.value)} maxLength={40} list="secciones-producto" placeholder="Ej. Bebidas" className="w-full" />
        </FormField>
        <datalist id="secciones-producto">
          {categorias.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>

        <div className="flex items-center gap-4">
          {foto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previa ?? ''} alt="" className="h-20 w-20 rounded-2xl object-cover" />
          ) : fotoActual ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fotoActual} alt="" className="h-20 w-20 rounded-2xl object-cover" />
          ) : (
            <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-ink/[0.05] text-muted">
              <ImageOff className="h-6 w-6" aria-hidden="true" />
            </span>
          )}
          <div className="flex flex-col gap-1">
            <label className="inline-flex min-h-11 cursor-pointer items-center text-[15px] font-medium text-ink underline decoration-ink/30 underline-offset-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40">
              {fotoActual || foto ? 'Cambiar foto' : 'Subir foto'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  setFoto(e.target.files?.[0] ?? null);
                  setQuitarFoto(false);
                }}
              />
            </label>
            {(fotoActual || foto) && (
              <button
                type="button"
                onClick={() => {
                  setFoto(null);
                  setQuitarFoto(true);
                }}
                className="self-start text-sm text-muted underline underline-offset-4 hover:text-ink"
              >
                Quitar foto
              </button>
            )}
            <p className="text-xs text-muted">JPG, PNG o WebP, hasta 2 MB.</p>
          </div>
        </div>

        <fieldset>
          <legend className="text-[13px] font-medium text-ink">Precio y stock</legend>
          <p className="mt-0.5 text-xs text-muted">Agrega opciones si lo vendes en tallas, sabores o tamaños. Stock vacío = lo haces sobre pedido.</p>
          <ul className="mt-2 flex flex-col gap-2">
            {filas.map((f) => (
              <li key={f.key} className="grid grid-cols-[1fr_6rem_5rem_auto] items-end gap-2">
                <Input
                  aria-label="Nombre de la opción"
                  value={f.nombre}
                  onChange={(e) => cambiar(f.key, 'nombre', e.target.value)}
                  maxLength={60}
                  placeholder={variasOpciones ? 'Ej. Grande' : 'Opción (opcional)'}
                  className="w-full"
                />
                <Input aria-label="Precio" inputMode="decimal" value={f.precio} onChange={(e) => cambiar(f.key, 'precio', e.target.value)} placeholder="$0" className="w-full tabular-nums" required />
                <Input aria-label="Stock" inputMode="numeric" value={f.stock} onChange={(e) => cambiar(f.key, 'stock', e.target.value)} placeholder="Stock" className="w-full tabular-nums" />
                <button
                  type="button"
                  onClick={() => setFilas((fs) => fs.filter((x) => x.key !== f.key))}
                  disabled={filas.length === 1}
                  aria-label="Quitar opción"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-ink/[0.05] hover:text-ink disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setFilas((fs) => [...fs, { key: Math.max(...fs.map((x) => x.key)) + 1, nombre: '', precio: '', stock: '', stockOriginal: null }])}
            className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-medium text-ink underline decoration-ink/30 underline-offset-4"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Agregar opción
          </button>
        </fieldset>

        <label className="flex items-center gap-3 text-[15px] text-ink">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="h-5 w-5 accent-current" />
          Se ve en mi página de pedidos
        </label>
        <label className="flex items-start gap-3 text-[15px] text-ink">
          <input type="checkbox" checked={agotado} onChange={(e) => setAgotado(e.target.checked)} className="mt-0.5 h-5 w-5 accent-current" />
          <span>
            Agotado por hoy
            <span className="block text-sm text-muted">Sigue en tu menú marcado como agotado, pero ya no se puede pedir.</span>
          </span>
        </label>

        <AvisoError error={error} />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {producto ? (
            confirmarBorrar ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-ink">¿Borrarlo? Los pedidos viejos se quedan como están.</span>
                <Button
                  type="button"
                  variant="danger"
                  className="min-h-11"
                  disabled={guardando}
                  onClick={() => correr(() => borrarProductoPedido(slug, producto.id), 'Producto borrado')}
                >
                  Sí, borrar
                </Button>
              </div>
            ) : (
              <Button type="button" variant="danger" className="min-h-11" onClick={() => setConfirmarBorrar(true)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Borrar
              </Button>
            )
          ) : (
            <span />
          )}
          <Button type="submit" className="min-h-11" isLoading={guardando}>
            Guardar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function FormAjustes({ slug, ajustes, esDueno }: { slug: string; ajustes: AjustesPedidos; esDueno: boolean }) {
  const { guardando, error, correr } = useCorrer();
  const [cupo, setCupo] = useState(ajustes.cupo == null ? '' : String(ajustes.cupo));
  const [domicilio, setDomicilio] = useState(ajustes.domicilio);
  const [citas, setCitas] = useState(ajustes.citas);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => guardarAjustesPedidos(slug, { cupo, domicilio, citas }), 'Ajustes guardados');
      }}
      className="mt-6 flex max-w-xl flex-col gap-5 rounded-3xl bg-surface p-5 ring-1 ring-border sm:p-6"
    >
      {!esDueno && <p className="rounded-xl bg-info-soft px-4 py-3 text-sm text-ink">Solo el dueño puede cambiar estos ajustes.</p>}
      <FormField label="¿Cuántos pedidos aceptas por día?" hint="Vacío = sin límite. Cuando se llena un día, tus clientes eligen otro.">
        <Input inputMode="numeric" value={cupo} onChange={(e) => setCupo(e.target.value)} placeholder="Sin límite" className="w-40 tabular-nums" disabled={!esDueno} />
      </FormField>
      <label className="flex items-start gap-3 text-[15px] text-ink">
        <input type="checkbox" checked={domicilio} onChange={(e) => setDomicilio(e.target.checked)} disabled={!esDueno} className="mt-0.5 h-5 w-5 accent-current" />
        <span>
          Hago envíos a domicilio
          <span className="block text-sm text-muted">Si no, tus clientes solo pueden pasar a recoger.</span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-[15px] text-ink">
        <input type="checkbox" checked={citas} onChange={(e) => setCitas(e.target.checked)} disabled={!esDueno} className="mt-0.5 h-5 w-5 accent-current" />
        <span>
          También doy citas
          <span className="block text-sm text-muted">Apágalo si solo vendes productos: tu enlace principal abre directo tu página de pedidos.</span>
        </span>
      </label>
      <AvisoError error={error} />
      {esDueno && (
        <Button type="submit" className="min-h-11 self-start" isLoading={guardando}>
          Guardar ajustes
        </Button>
      )}
    </form>
  );
}
