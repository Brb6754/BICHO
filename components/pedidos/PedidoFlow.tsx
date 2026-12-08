'use client';

import { useMemo, useState } from 'react';
import { Check, Loader2, MessageCircle, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { formatoPesos } from '@/lib/caja/resumen';
import { formatFolio } from '@/lib/quotes/totals';
import { addDaysKey } from '@/lib/dates/tenantTime';
import { DIAS_MAX_ADELANTE, MAX_CANTIDAD, nombreLinea, totalPedidoCents } from '@/lib/pedidos/logica';
import { waGuardarHref } from '@/lib/whatsapp/phone';

// El carrito de /pedir (db/064). Celular primero: el catálogo arriba, una
// barra fija abajo con el total que lleva a "Tu pedido", y ahí los datos.
// Los precios de aquí son para mostrar: el servidor los vuelve a sacar de
// la base y es su total el que se confirma.

export type VariantePublica = { id: string; nombre: string; precioCents: number; stock: number | null };
export type ProductoPublico = { id: string; nombre: string; descripcion: string; fotoUrl: string | null; variantes: VariantePublica[] };

type Linea = { varianteId: string; cantidad: number };

const BOTON_CTA =
  'inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-[15px] font-semibold text-[rgb(var(--color-cta-fg))] transition active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2';
const PASO =
  'inline-flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-border text-ink transition hover:bg-ink/[0.05] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

function precioDesde(p: ProductoPublico): string {
  const precios = p.variantes.map((v) => v.precioCents);
  const min = Math.min(...precios);
  return precios.some((x) => x !== min) ? `Desde ${formatoPesos(min)}` : formatoPesos(min);
}

export function PedidoFlow({
  slug,
  businessName,
  productos,
  domicilio,
  hoy,
  privacidadUrl,
  whatsappLive = false,
}: {
  slug: string;
  businessName: string;
  productos: ProductoPublico[];
  domicilio: boolean;
  /** Día del negocio, YYYY-MM-DD. */
  hoy: string;
  privacidadUrl: string;
  /** WhatsApp Cloud API configurado en el servidor: decide qué canal prometer. */
  whatsappLive?: boolean;
}) {
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [entrega, setEntrega] = useState<'recoger' | 'domicilio'>('recoger');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<{ folio: number; totalCents: number; telefono: string; emailed: boolean; direccion: string } | null>(null);

  const variantes = useMemo(() => {
    const m = new Map<string, { v: VariantePublica; p: ProductoPublico }>();
    for (const p of productos) for (const v of p.variantes) m.set(v.id, { v, p });
    return m;
  }, [productos]);

  const enCarrito = lineas.flatMap((l) => {
    const x = variantes.get(l.varianteId);
    return x ? [{ ...l, ...x }] : [];
  });
  const total = totalPedidoCents(enCarrito.map((l) => ({ cantidad: l.cantidad, precioCents: l.v.precioCents })));
  const piezas = enCarrito.reduce((s, l) => s + l.cantidad, 0);

  /** Lo más que se puede pedir de una variante: el stock (si lo lleva) o el tope. */
  const tope = (v: VariantePublica) => Math.min(MAX_CANTIDAD, v.stock ?? MAX_CANTIDAD);

  function sumar(varianteId: string, cambio: number) {
    const v = variantes.get(varianteId)?.v;
    if (!v) return;
    setLineas((ls) => {
      const actual = ls.find((l) => l.varianteId === varianteId)?.cantidad ?? 0;
      const nueva = Math.max(0, Math.min(tope(v), actual + cambio));
      const resto = ls.filter((l) => l.varianteId !== varianteId);
      return nueva === 0 ? resto : actual === 0 ? [...ls, { varianteId, cantidad: nueva }] : ls.map((l) => (l.varianteId === varianteId ? { ...l, cantidad: nueva } : l));
    });
  }

  async function enviar(form: HTMLFormElement) {
    const fd = new FormData(form);
    setEnviando(true);
    setError(null);
    try {
      const res = await fetch('/api/pedidos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug,
          nombre: fd.get('nombre'),
          telefono: fd.get('telefono'),
          email: fd.get('email') || null,
          entrega,
          direccion: fd.get('direccion') ?? '',
          fecha: fd.get('fecha'),
          notas: fd.get('notas') ?? '',
          items: lineas.map((l) => ({ variante_id: l.varianteId, cantidad: l.cantidad })),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body?.error ?? 'No se pudo enviar tu pedido. Inténtalo otra vez.');
        return;
      }
      setListo({
        folio: body.folio,
        totalCents: body.total_cents,
        telefono: String(fd.get('telefono') ?? ''),
        emailed: Boolean(fd.get('email')),
        direccion: String(fd.get('direccion') ?? '').trim(),
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('Sin conexión. Revisa tu internet e inténtalo otra vez.');
    } finally {
      setEnviando(false);
    }
  }

  if (listo) {
    const guardarHref = waGuardarHref(
      listo.telefono,
      [
        `Mi pedido en ${businessName}`,
        `Folio #${formatFolio(listo.folio)} · ${formatoPesos(listo.totalCents)}`,
        entrega === 'domicilio' ? `Envío a domicilio${listo.direccion ? `: ${listo.direccion}` : ''}` : 'Paso a recogerlo',
        enCarrito.map((l) => `${l.cantidad}× ${nombreLinea(l.p.nombre, l.v.nombre)}`).join(', '),
      ].join('\n')
    );
    return (
      <div className="rounded-3xl bg-surface p-6 text-center shadow-sm ring-1 ring-border sm:p-8" role="status">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
          <Check className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-xl font-semibold text-ink">¡Pedido enviado!</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          {businessName} recibió tu pedido <strong className="text-ink">#{formatFolio(listo.folio)}</strong> por{' '}
          <strong className="text-ink">{formatoPesos(listo.totalCents)}</strong>.
          {whatsappLive
            ? ' Te enviaremos la confirmación de tu pedido por WhatsApp.'
            : listo.emailed
              ? ' Te enviamos la confirmación por correo.'
              : ''}
        </p>
        <p className="mt-3 text-sm text-muted">Pagas al recibir o por transferencia; el negocio te dice cómo.</p>
        <a
          href={guardarHref}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-border bg-surface px-6 text-sm font-medium text-ink transition-colors hover:border-primary/40"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          Guardar en mi WhatsApp
        </a>
      </div>
    );
  }

  return (
    <div className="pb-24">
      <ul className="flex flex-col gap-3">
        {productos.map((p) => (
          <TarjetaProducto key={p.id} p={p} cantidadDe={(id) => lineas.find((l) => l.varianteId === id)?.cantidad ?? 0} tope={tope} onSumar={sumar} />
        ))}
      </ul>

      <section id="tu-pedido" aria-labelledby="tu-pedido-titulo" className="mt-8 scroll-mt-6 rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-border sm:p-6">
        <h2 id="tu-pedido-titulo" className="text-lg font-semibold text-ink">
          Tu pedido
        </h2>
        {enCarrito.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Agrega productos de la lista para hacer tu pedido.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              enviar(e.currentTarget);
            }}
          >
            <ul className="mt-3 divide-y divide-border">
              {enCarrito.map((l) => (
                <li key={l.varianteId} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] text-ink">{nombreLinea(l.p.nombre, l.v.nombre)}</p>
                    <p className="text-[13px] text-muted tabular-nums">
                      {l.cantidad} × {formatoPesos(l.v.precioCents)}
                    </p>
                  </div>
                  <p className="text-[15px] font-semibold tabular-nums text-ink">{formatoPesos(l.cantidad * l.v.precioCents)}</p>
                  <button type="button" onClick={() => sumar(l.varianteId, -l.cantidad)} aria-label={`Quitar ${nombreLinea(l.p.nombre, l.v.nombre)}`} className={PASO}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            <p className="flex items-baseline justify-between border-t border-border pt-3 text-ink">
              <span className="text-[15px] font-medium">Total</span>
              <span className="text-xl font-bold tabular-nums">{formatoPesos(total)}</span>
            </p>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pd-nombre">Tu nombre</Label>
                <Input id="pd-nombre" name="nombre" required maxLength={200} autoComplete="name" className="w-full" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pd-tel">WhatsApp</Label>
                <Input id="pd-tel" name="telefono" required type="tel" inputMode="tel" autoComplete="tel" placeholder="618 123 4567" className="w-full tabular-nums" aria-describedby="pd-tel-ayuda" />
                <p id="pd-tel-ayuda" className="text-[13px] text-muted">
                  Te enviaremos la confirmación de tu pedido por {whatsappLive ? 'WhatsApp' : 'correo'}.
                </p>
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="pd-email">
                  Correo <span className="font-normal text-muted">(opcional)</span>
                </Label>
                <Input id="pd-email" name="email" type="email" maxLength={200} autoComplete="email" className="w-full" />
              </div>

              <fieldset className="sm:col-span-2">
                <legend className="mb-2 text-sm font-medium text-ink">¿Cómo lo quieres?</legend>
                <div className="flex flex-wrap gap-2">
                  {(['recoger', 'domicilio'] as const)
                    .filter((e) => e === 'recoger' || domicilio)
                    .map((e) => (
                      <label
                        key={e}
                        className="cursor-pointer select-none rounded-full border border-border px-4 py-2 text-sm text-ink transition-colors has-[:checked]:border-transparent has-[:checked]:bg-ink has-[:checked]:text-paper has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink/40"
                      >
                        <input type="radio" name="entrega" value={e} checked={entrega === e} onChange={() => setEntrega(e)} className="sr-only" />
                        {e === 'recoger' ? 'Paso a recogerlo' : 'Envío a domicilio'}
                      </label>
                    ))}
                </div>
              </fieldset>
              {entrega === 'domicilio' && (
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="pd-dir">Dirección de entrega</Label>
                  <Input id="pd-dir" name="direccion" required maxLength={300} autoComplete="street-address" placeholder="Calle, número, colonia" className="w-full" />
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pd-fecha">¿Para qué día?</Label>
                <Input id="pd-fecha" name="fecha" type="date" required min={hoy} max={addDaysKey(hoy, DIAS_MAX_ADELANTE)} defaultValue={hoy} className="w-full" />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="pd-notas">
                  Notas <span className="font-normal text-muted">(opcional)</span>
                </Label>
                <textarea
                  id="pd-notas"
                  name="notas"
                  maxLength={500}
                  rows={3}
                  placeholder="Ej. sin nuez, dedicatoria «Feliz cumple, Sofi»"
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                />
              </div>
            </div>

            {error && (
              <p className="mt-4 rounded-xl bg-error-soft px-4 py-3 text-sm text-ink" role="alert">
                {error}
              </p>
            )}

            <button type="submit" disabled={enviando} className={`${BOTON_CTA} mt-5 w-full`}>
              {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Enviar pedido · {formatoPesos(total)}
            </button>
            <p className="mt-3 text-center text-[13px] text-muted">
              Sin pago en línea: pagas al recibir o por transferencia.{' '}
              <a href={privacidadUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                Aviso de privacidad
              </a>
            </p>
          </form>
        )}
      </section>

      {piezas > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:hidden">
          <a href="#tu-pedido" className={`${BOTON_CTA} w-full`}>
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            Ver mi pedido · {piezas} {piezas === 1 ? 'pieza' : 'piezas'} · {formatoPesos(total)}
          </a>
        </div>
      )}
    </div>
  );
}

function TarjetaProducto({
  p,
  cantidadDe,
  tope,
  onSumar,
}: {
  p: ProductoPublico;
  cantidadDe: (varianteId: string) => number;
  tope: (v: VariantePublica) => number;
  onSumar: (varianteId: string, cambio: number) => void;
}) {
  const [elegida, setElegida] = useState(() => (p.variantes.find((v) => v.stock !== 0) ?? p.variantes[0]).id);
  const v = p.variantes.find((x) => x.id === elegida) ?? p.variantes[0];
  const cantidad = cantidadDe(v.id);
  const agotado = v.stock === 0;
  const conVariantes = p.variantes.length > 1 || Boolean(p.variantes[0]?.nombre);

  return (
    <li className="overflow-hidden rounded-3xl bg-surface shadow-sm ring-1 ring-border">
      <div className="flex gap-4 p-4 sm:p-5">
        {p.fotoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.fotoUrl} alt={p.nombre} loading="lazy" className="h-24 w-24 shrink-0 rounded-2xl object-cover sm:h-28 sm:w-28" />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-[17px] font-semibold text-ink">{p.nombre}</h3>
          {p.descripcion && <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-muted">{p.descripcion}</p>}
          <p className="mt-2 text-[15px] font-semibold tabular-nums text-ink">{conVariantes ? formatoPesos(v.precioCents) : precioDesde(p)}</p>
        </div>
      </div>

      {conVariantes && (
        <div role="radiogroup" aria-label={`Opciones de ${p.nombre}`} className="flex flex-wrap gap-2 px-4 sm:px-5">
          {p.variantes.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={x.id === v.id}
              onClick={() => setElegida(x.id)}
              className={`min-h-11 rounded-full px-4 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                x.id === v.id ? 'bg-ink text-paper' : 'text-ink ring-1 ring-border hover:bg-ink/[0.05]'
              } ${x.stock === 0 ? 'line-through opacity-60' : ''}`}
            >
              {x.nombre || 'Única'}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 p-4 sm:px-5">
        {agotado ? (
          <p className="text-sm font-medium text-muted">Agotado</p>
        ) : cantidad === 0 ? (
          <button type="button" onClick={() => onSumar(v.id, 1)} className={`${BOTON_CTA} min-h-11 py-2`}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Agregar
          </button>
        ) : (
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => onSumar(v.id, -1)} aria-label={`Quitar uno de ${nombreLinea(p.nombre, v.nombre)}`} className={PASO}>
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-6 text-center text-lg font-semibold tabular-nums text-ink" aria-live="polite">
              {cantidad}
            </span>
            <button
              type="button"
              onClick={() => onSumar(v.id, 1)}
              disabled={cantidad >= tope(v)}
              aria-label={`Agregar uno de ${nombreLinea(p.nombre, v.nombre)}`}
              className={PASO}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
        {v.stock != null && v.stock > 0 && v.stock <= 5 && <p className="text-[13px] text-muted">Quedan {v.stock}</p>}
      </div>
    </li>
  );
}
