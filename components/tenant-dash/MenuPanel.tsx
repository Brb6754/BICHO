'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExternalLink, Printer, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { FormField } from '@/components/tenant-dash/ui/FormField';
import { CopyLinkButton } from '@/components/tenant-dash/CopyLinkButton';
import { toast } from '@/components/tenant-dash/ui/Toast';
import { guardarMenu } from '@/app/t/[slug]/dashboard/menu/actions';

// El panel de /dashboard/menu (db/066). Los links internos van por ruta
// pública (sin /t/{slug}): el proxy los reescribe.
export function MenuPanel({
  slug,
  esDueno,
  activo: activoInicial,
  publicado,
  mesas: mesasIniciales,
  url,
  resumen,
}: {
  slug: string;
  esDueno: boolean;
  activo: boolean;
  /** Prendido Y servido (plan + Pedidos): lo que de verdad ve el cliente. */
  publicado: boolean;
  mesas: number;
  url: string;
  resumen: { productos: number; secciones: number; agotados: number };
}) {
  const router = useRouter();
  const [activo, setActivo] = useState(activoInicial);
  const [mesas, setMesas] = useState(mesasIniciales ? String(mesasIniciales) : '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    const r = await guardarMenu(slug, { activo, mesas });
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    toast(activo ? 'Menú guardado' : 'Menú apagado');
    router.refresh();
  }

  const tarjeta = 'rounded-3xl bg-surface p-5 ring-1 ring-border sm:p-6';
  const linkSecundario =
    'inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-ink transition hover:bg-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

  return (
    <div className="mt-6 grid max-w-3xl gap-4">
      <form onSubmit={guardar} className={`${tarjeta} flex flex-col gap-5`}>
        {!esDueno && <p className="rounded-xl bg-info-soft px-4 py-3 text-sm text-ink">Solo el dueño puede cambiar estos ajustes.</p>}
        <label className="flex items-start gap-3 text-[15px] text-ink">
          <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} disabled={!esDueno} className="mt-0.5 h-5 w-5 accent-current" />
          <span>
            Publicar mi menú
            <span className="block text-sm text-muted">Apagado, el QR abre una página que no existe. Tus productos no se tocan.</span>
          </span>
        </label>
        <FormField label="¿Cuántas mesas tienes?" optional hint="Sale una tarjeta con QR para cada mesa, más un póster general.">
          <Input inputMode="numeric" value={mesas} onChange={(e) => setMesas(e.target.value)} placeholder="0" className="w-32 tabular-nums" disabled={!esDueno} />
        </FormField>
        {error && <p role="alert" className="rounded-xl bg-error-soft px-4 py-3 text-sm text-ink">{error}</p>}
        {esDueno && (
          <Button type="submit" className="min-h-11 self-start" isLoading={guardando}>
            Guardar
          </Button>
        )}
      </form>

      <section className={tarjeta}>
        <h2 className="text-[15px] font-semibold text-ink">Tu menú y sus QR</h2>
        {publicado ? (
          <p className="mt-1 break-all text-sm text-muted">{url}</p>
        ) : (
          <p className="mt-1 text-sm text-muted">Publícalo para que el link y los QR funcionen.</p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {publicado && <CopyLinkButton url={url} label="Copiar enlace del menú" />}
          {publicado && (
            <a href={url} target="_blank" rel="noreferrer" className={linkSecundario}>
              <ExternalLink className="h-4 w-4 text-muted" aria-hidden="true" /> Ver mi menú
            </a>
          )}
          <a href="/menu/imprimir" className={linkSecundario}>
            <Printer className="h-4 w-4 text-muted" aria-hidden="true" /> Imprimir QR de mesas
          </a>
        </div>
      </section>

      <section className={tarjeta}>
        <h2 className="text-[15px] font-semibold text-ink">Lo que sale en tu menú</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          {resumen.productos === 0
            ? 'Todavía no tienes productos con precio.'
            : `${resumen.productos} ${resumen.productos === 1 ? 'producto' : 'productos'}${
                resumen.secciones ? ` en ${resumen.secciones} ${resumen.secciones === 1 ? 'sección' : 'secciones'}` : ''
              }${resumen.agotados ? ` · ${resumen.agotados} agotado${resumen.agotados === 1 ? '' : 's'}` : ''}.`}
          {resumen.productos > 0 && resumen.secciones === 0 && ' Ponle sección a cada producto (Desayunos, Bebidas, Postres) para que tu menú salga agrupado.'}
        </p>
        <a href="/dashboard/pedidos" className={`${linkSecundario} mt-4`}>
          <ShoppingBag className="h-4 w-4 text-muted" aria-hidden="true" /> Editar productos en Pedidos
        </a>
      </section>
    </div>
  );
}
