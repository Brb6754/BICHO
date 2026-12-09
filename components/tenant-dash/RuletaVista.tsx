'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ExternalLink, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SectionHeading } from '@/components/tenant-dash/PageHeader';
import { toast } from '@/components/tenant-dash/ui/Toast';
import { MAX_PREMIOS, pesoTotal, type ConfigRuleta, type Premio } from '@/lib/ruleta/logica';
import { guardarRuleta, marcarCanjeado } from '@/app/t/[slug]/dashboard/ruleta/actions';

// La pantalla de la Ruleta (db/065): configuración, póster con QR y la
// lista de giros donde la caja busca el código y lo marca canjeado.

export type GiroFila = {
  id: string;
  nombre: string;
  telefono: string;
  premio: string;
  sinPremio: boolean;
  codigo: string | null;
  cuando: string;
  vence: string | null;
  vencido: boolean;
  canjeado: boolean;
};

const nuevoId = () => Math.random().toString(36).slice(2, 10);

const linkSecundario =
  'inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-2xl px-3 text-[15px] font-medium text-ink ring-1 ring-border transition-colors hover:bg-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

export function RuletaVista({
  slug,
  config,
  giros,
  q,
  ruletaUrl,
  posterUrl,
  qr,
}: {
  slug: string;
  config: ConfigRuleta;
  giros: GiroFila[];
  q: string;
  ruletaUrl: string;
  posterUrl: string;
  qr: React.ReactNode;
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [activa, setActiva] = useState(config.activa);
  const [premios, setPremios] = useState<Premio[]>(
    config.premios.length
      ? config.premios
      : [
          { id: nuevoId(), texto: '', peso: 20, sinPremio: false },
          { id: nuevoId(), texto: 'Sigue participando', peso: 50, sinPremio: true },
        ]
  );
  const [vigencia, setVigencia] = useState(config.vigenciaDias);
  const [dias, setDias] = useState(config.diasEntreGiros);
  const total = pesoTotal(premios.filter((p) => p.peso > 0));

  const cambiar = (id: string, campo: Partial<Premio>) => setPremios((ps) => ps.map((p) => (p.id === id ? { ...p, ...campo } : p)));

  function guardar() {
    startTransition(async () => {
      const r = await guardarRuleta(slug, { activa, premios, vigenciaDias: vigencia, diasEntreGiros: dias });
      if (r.ok) {
        toast('Ruleta guardada.');
        router.refresh();
      } else toast(r.error, 'error');
    });
  }

  function canjear(id: string) {
    startTransition(async () => {
      const r = await marcarCanjeado(slug, id);
      if (r.ok) {
        toast('Premio canjeado.');
        router.refresh();
      } else toast(r.error, 'error');
    });
  }

  return (
    <div className="mt-8 space-y-10">
      {/* ── Configuración ─────────────────────────────── */}
      <section>
        <SectionHeading title="Tu ruleta" />
        <div className="mt-4 rounded-2xl bg-surface p-5 ring-1 ring-border sm:p-6">
          <label className="flex items-center justify-between gap-4">
            <span>
              <span className="block text-[15px] font-medium text-ink">{activa ? 'Prendida' : 'Apagada'}</span>
              <span className="block text-sm text-muted">{activa ? 'Tus clientes pueden girar desde el QR.' : 'El QR dice que hoy no hay ruleta.'}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={activa}
              onChange={(e) => setActiva(e.target.checked)}
              className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-ink/15 transition-colors before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-surface before:shadow before:transition-transform checked:bg-primary checked:before:translate-x-[1.375rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            />
          </label>

          <div className="mt-6 border-t border-border pt-5">
            <p className="text-[15px] font-medium text-ink">Opciones de la ruleta</p>
            <p className="mt-1 text-sm text-muted">La probabilidad es relativa: con pesos 10 y 30, la segunda sale tres veces más.</p>
            <ul className="mt-4 space-y-3">
              {premios.map((p, i) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <Input
                    aria-label={`Opción ${i + 1}`}
                    value={p.texto}
                    maxLength={60}
                    placeholder={p.sinPremio ? 'Sigue participando' : 'Ej. Un café gratis'}
                    onChange={(e) => cambiar(p.id, { texto: e.target.value })}
                    className="min-w-0 flex-1"
                  />
                  <Input
                    aria-label={`Peso de la opción ${i + 1}`}
                    type="number"
                    min={1}
                    max={100}
                    value={p.peso}
                    onChange={(e) => cambiar(p.id, { peso: Math.floor(Number(e.target.value)) || 0 })}
                    className="w-20"
                  />
                  <span className="w-12 text-right text-sm tabular-nums text-muted">{total > 0 && p.peso > 0 ? `${Math.round((p.peso / total) * 100)}%` : '—'}</span>
                  <label className="flex items-center gap-1.5 text-sm text-muted">
                    <input type="checkbox" checked={p.sinPremio} onChange={(e) => cambiar(p.id, { sinPremio: e.target.checked })} />
                    Sin premio
                  </label>
                  <button
                    type="button"
                    onClick={() => setPremios((ps) => ps.filter((x) => x.id !== p.id))}
                    disabled={premios.length <= 2}
                    aria-label={`Quitar opción ${i + 1}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-ink/[0.05] disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
            {premios.length < MAX_PREMIOS && (
              <button
                type="button"
                onClick={() => setPremios((ps) => [...ps, { id: nuevoId(), texto: '', peso: 10, sinPremio: false }])}
                className={`${linkSecundario} mt-3`}
              >
                <Plus className="h-4 w-4" /> Agregar opción
              </button>
            )}
          </div>

          <div className="mt-6 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              El código vale por (días)
              <Input type="number" min={1} max={90} value={vigencia} onChange={(e) => setVigencia(Math.floor(Number(e.target.value)) || 0)} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              Cada persona gira una vez cada (días)
              <Input type="number" min={1} max={365} value={dias} onChange={(e) => setDias(Math.floor(Number(e.target.value)) || 0)} />
            </label>
          </div>

          <div className="mt-6 flex justify-end">
            <Button onClick={guardar} isLoading={pendiente} disabled={pendiente}>
              Guardar
            </Button>
          </div>
        </div>
      </section>

      {/* ── Póster ─────────────────────────────────────── */}
      <section>
        <SectionHeading title="Póster con QR" />
        <div className="mt-4 flex flex-col items-center gap-5 rounded-2xl bg-surface p-5 ring-1 ring-border sm:flex-row sm:p-6">
          <div className="w-36 shrink-0 overflow-hidden rounded-xl ring-1 ring-border">{qr}</div>
          <div className="min-w-0 text-center sm:text-left">
            <p className="text-[15px] font-medium text-ink">Imprímelo y pégalo junto a la caja</p>
            <p className="mt-1 break-all text-sm text-muted">{ruletaUrl.replace(/^https?:\/\//, '')}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
              <a href={posterUrl} target="_blank" rel="noreferrer" className={linkSecundario}>
                <Printer className="h-4 w-4" /> Imprimir póster
              </a>
              <a href={ruletaUrl} target="_blank" rel="noreferrer" className={linkSecundario}>
                <ExternalLink className="h-4 w-4" /> Ver la ruleta
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Giros ──────────────────────────────────────── */}
      <section>
        <SectionHeading title="Giros" meta={giros.length ? `${giros.length}${giros.length === 200 ? '+' : ''}` : undefined} />
        <form method="get" className="mt-4 flex gap-2" role="search">
          <Input name="q" defaultValue={q} placeholder="Busca por código, ej. K7M2QX" aria-label="Buscar por código" className="min-w-0 flex-1 uppercase" maxLength={10} />
          <Button type="submit" variant="outline">
            <Search className="h-4 w-4" /> Buscar
          </Button>
        </form>
        {giros.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border px-5 py-8 text-center text-sm text-muted">
            {q ? `No hay ningún giro con el código ${q}.` : 'Todavía nadie gira. Pega el póster y aquí verás a cada participante.'}
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl bg-surface ring-1 ring-border">
            {giros.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium text-ink">
                    {g.nombre} <span className="font-normal text-muted">· {g.telefono}</span>
                  </p>
                  <p className="truncate text-sm text-muted">
                    {g.premio} · {g.cuando}
                  </p>
                </div>
                {g.codigo && <span className="font-mono text-[15px] font-semibold tracking-widest text-ink">{g.codigo}</span>}
                {g.sinPremio ? (
                  <span className="rounded-full bg-ink/[0.07] px-2.5 py-1 text-xs text-muted">Sin premio</span>
                ) : g.canjeado ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs text-success">
                    <Check className="h-3 w-3" /> Canjeado
                  </span>
                ) : g.vencido ? (
                  <span className="rounded-full bg-ink/[0.07] px-2.5 py-1 text-xs text-muted">Venció el {g.vence}</span>
                ) : (
                  <Button variant="outline" onClick={() => canjear(g.id)} disabled={pendiente}>
                    Marcar canjeado
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
