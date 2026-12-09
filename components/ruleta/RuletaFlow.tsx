'use client';

import { useRef, useState } from 'react';
import { Gift, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { giroHacia } from '@/lib/ruleta/logica';

// La ruleta de /ruleta (db/065). El premio lo decide /api/ruleta; aquí
// solo se anima la rueda hasta el id que devolvió el servidor. Con
// prefers-reduced-motion no gira: salta directo al resultado.

export type OpcionPublica = { id: string; texto: string; sinPremio: boolean };

type Resultado = { premio: string; sinPremio: boolean; codigo: string | null; vence: string | null; dias: number };

const BOTON_CTA =
  'inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-[15px] font-semibold text-[rgb(var(--color-cta-fg))] transition active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2';

const DURACION_MS = 4800;
const R = 96;

function punto(grados: number, radio: number) {
  const rad = ((grados - 90) * Math.PI) / 180;
  return `${(radio * Math.cos(rad)).toFixed(2)} ${(radio * Math.sin(rad)).toFixed(2)}`;
}

const corto = (t: string) => (t.length > 18 ? `${t.slice(0, 17)}…` : t);

function Rueda({ opciones, giro, animar }: { opciones: OpcionPublica[]; giro: number; animar: boolean }) {
  const seg = 360 / opciones.length;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[340px]">
      {/* El puntero: fijo arriba, la rueda gira debajo. */}
      <svg viewBox="0 0 24 20" className="absolute left-1/2 top-0 z-10 h-7 w-8 -translate-x-1/2 -translate-y-1 drop-shadow" aria-hidden="true">
        <path d="M12 20 L2 2 Q12 -2 22 2 Z" className="fill-ink" />
      </svg>
      <svg
        viewBox="-100 -100 200 200"
        className="h-full w-full drop-shadow-xl"
        role="img"
        aria-label={`Ruleta con ${opciones.length} opciones`}
      >
        <circle r="99" className="fill-ink" />
        <g
          style={{
            transform: `rotate(${giro}deg)`,
            transition: animar ? `transform ${DURACION_MS}ms cubic-bezier(0.15, 0.85, 0.2, 1)` : 'none',
          }}
        >
          {opciones.map((o, i) => {
            const a0 = i * seg;
            const a1 = a0 + seg;
            // Con número impar, la última no puede repetir el color de la primera.
            const tono = i % 2 === 0 ? (i === opciones.length - 1 ? 2 : 0) : 1;
            const relleno = ['fill-primary', 'fill-surface', 'fill-paper'][tono];
            const letra = tono === 0 ? 'fill-[rgb(var(--color-cta-fg))]' : 'fill-ink';
            const medio = a0 + seg / 2;
            return (
              <g key={o.id}>
                {opciones.length === 1 ? (
                  <circle r={R} className={relleno} />
                ) : (
                  <path
                    d={`M0 0 L${punto(a0, R)} A${R} ${R} 0 ${seg > 180 ? 1 : 0} 1 ${punto(a1, R)} Z`}
                    className={`${relleno} stroke-ink/15`}
                    strokeWidth="0.6"
                  />
                )}
                {/* En la mitad izquierda el texto se voltea para no leerse de cabeza. */}
                <text
                  transform={`rotate(${medio}) translate(0 -56) rotate(${medio > 180 ? 90 : -90})`}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={`${letra} text-[7.5px] font-semibold`}
                >
                  {corto(o.texto)}
                </text>
              </g>
            );
          })}
        </g>
        <circle r="13" className="fill-surface stroke-ink" strokeWidth="3" />
      </svg>
    </div>
  );
}

export function RuletaFlow({ slug, opciones, privacidadUrl }: { slug: string; opciones: OpcionPublica[]; privacidadUrl: string }) {
  const [giro, setGiro] = useState(0);
  const [animar, setAnimar] = useState(false);
  const [estado, setEstado] = useState<'form' | 'girando' | 'listo'>('form');
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const resultadoRef = useRef<HTMLDivElement>(null);
  const premios = opciones.filter((o) => !o.sinPremio);

  async function girar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    setEstado('girando');
    let data: Record<string, unknown> = {};
    try {
      const res = await fetch('/api/ruleta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, nombre: f.get('nombre'), telefono: f.get('telefono'), acepto: f.get('acepto') === 'on' }),
      });
      data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(typeof data.error === 'string' ? data.error : 'No se pudo girar.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo girar.');
      setEstado('form');
      return;
    }

    const r: Resultado = {
      premio: String(data.premio),
      sinPremio: data.sinPremio === true,
      codigo: typeof data.codigo === 'string' ? data.codigo : null,
      vence: typeof data.vence === 'string' ? data.vence : null,
      dias: Number(data.dias) || 30,
    };
    const i = opciones.findIndex((o) => o.id === data.premioId);
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches || i < 0;
    if (!quieto) {
      // Solo estético: dónde cae dentro de la rebanada ya ganadora.
      const jitter = (Math.random() - 0.5) * (360 / opciones.length) * 0.6;
      setAnimar(true);
      setGiro((g) => giroHacia(i, opciones.length, g, jitter));
    }
    setTimeout(
      () => {
        setResultado(r);
        setEstado('listo');
        requestAnimationFrame(() => resultadoRef.current?.focus());
      },
      quieto ? 0 : DURACION_MS + 900
    );
  }

  return (
    <div className="rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-border sm:p-8">
      {estado !== 'listo' || !resultado ? (
        <>
          <h2 className="text-center text-xl font-semibold tracking-tight text-ink sm:text-2xl">Gira y gana</h2>
          <p className="mt-1 text-center text-sm text-muted">Deja tus datos y gira la ruleta. Tu premio sale al momento.</p>
          <div className="mt-6">
            <Rueda opciones={opciones} giro={giro} animar={animar} />
          </div>
          {premios.length > 0 && (
            <p className="mx-auto mt-5 max-w-md text-center text-[13px] leading-relaxed text-muted">
              Puedes ganar: {premios.map((p) => p.texto).join(' · ')}
            </p>
          )}

          <form onSubmit={girar} className="mx-auto mt-6 grid max-w-md gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rl-nombre">Tu nombre</Label>
              <Input id="rl-nombre" name="nombre" required minLength={2} maxLength={80} autoComplete="name" className="w-full" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rl-tel">Tu WhatsApp (10 dígitos)</Label>
              <Input
                id="rl-tel"
                name="telefono"
                type="tel"
                inputMode="numeric"
                required
                pattern="[0-9 \-]{10,14}"
                maxLength={14}
                autoComplete="tel-national"
                placeholder="618 123 4567"
                className="w-full"
              />
            </div>
            <label className="flex items-start gap-2.5 text-sm text-ink">
              <input type="checkbox" name="acepto" required className="mt-0.5 h-4 w-4 accent-[rgb(var(--color-primary))]" />
              <span>
                Acepto el{' '}
                <a href={privacidadUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                  aviso de privacidad
                </a>{' '}
                y que el negocio me contacte por WhatsApp.
              </span>
            </label>
            {error && (
              <p className="rounded-xl bg-error-soft px-4 py-3 text-sm text-ink" role="alert">
                {error}
              </p>
            )}
            <button type="submit" disabled={estado === 'girando'} className={`${BOTON_CTA} w-full`}>
              {estado === 'girando' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {estado === 'girando' ? 'Girando…' : 'Girar la ruleta'}
            </button>
            <p className="text-center text-[12px] text-muted">Un giro por persona cada cierto tiempo.</p>
          </form>
        </>
      ) : (
        <div ref={resultadoRef} tabIndex={-1} className="mx-auto max-w-md text-center outline-none" aria-live="polite">
          {resultado.sinPremio ? (
            <>
              <p className="text-2xl font-semibold tracking-tight text-ink">¡Uy, casi!</p>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">
                Esta vez no tocó premio. Vuelve a girar en {resultado.dias} {resultado.dias === 1 ? 'día' : 'días'}.
              </p>
            </>
          ) : (
            <>
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary text-[rgb(var(--color-cta-fg))] motion-safe:animate-pop-in">
                <Gift className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="mt-4 text-sm font-medium uppercase tracking-wide text-muted">¡Ganaste!</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight text-ink">{resultado.premio}</p>
              <div className="mt-6 rounded-2xl border-2 border-dashed border-primary/50 bg-primary/[0.06] px-4 py-5">
                <p className="text-[13px] text-muted">Tu código</p>
                <p className="mt-1 font-mono text-4xl font-bold tracking-[0.25em] text-ink">{resultado.codigo}</p>
              </div>
              <p className="mt-4 text-[15px] text-ink">Enséñalo en caja para canjearlo.</p>
              {resultado.vence && <p className="mt-1 text-sm text-muted">Válido hasta el {resultado.vence}.</p>}
              <p className="mt-4 text-[13px] text-muted">Tómale captura a esta pantalla para no perderlo.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
