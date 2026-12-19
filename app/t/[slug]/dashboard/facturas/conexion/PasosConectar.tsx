'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmForm } from '@/components/ui/ConfirmForm';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { FormField } from '@/components/tenant-dash/ui/FormField';
import { HelpTip } from '@/components/tenant-dash/ui/HelpTip';
import { toast } from '@/components/tenant-dash/ui/Toast';
import { CheckAnimado, Chip } from '@/components/tenant-dash/dinero/Visual';
import { REGIMENES_EMISOR } from '@/lib/billing/validarFiscal';
import type { EstadoConexion, FormDatosFiscales } from '@/lib/billing/organizacion';
import { activarAction, guardarDatosAction, revisarConexionAction, subirLogoAction, subirSelloAction, type ResultadoPaso } from './actions';

// Los cuatro pasos para que un negocio haga facturas reales. El estado
// viene de Facturapi en cada carga; aquí solo se pinta y se envía. Un paso
// hecho se pliega pero se puede volver a abrir: el sello vence y los datos
// del SAT cambian.

const SAT_SELLO =
  'https://wwwmat.sat.gob.mx/tramites/17507/envia-la-solicitud-para-tu-certificado-de-sello-digital-para-emitir-facturas-electronicas';
const CARTA = 'https://www.facturapi.io/manifiesto';
const ENLACE =
  'inline-flex min-h-11 items-center gap-1.5 text-[15px] font-medium text-ink underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';
const CAMPO = 'h-12 w-full text-[16px]';

// El error se queda a la vista junto al botón (no en un toast que se va) y lo escrito no se borra.
function useEnviar() {
  const [enviando, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const enviar = (accion: () => Promise<ResultadoPaso>, bien: (r: Extract<ResultadoPaso, { ok: true }>) => void) =>
    startTransition(async () => {
      setError(null);
      try {
        const r = await accion();
        if (r.ok) bien(r);
        else setError(r.error);
      } catch {
        setError('No se pudo enviar. Revisa tu internet e inténtalo otra vez.');
      }
    });
  return { enviando, error, enviar };
}

function Problema({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="break-words rounded-2xl bg-error-soft px-4 py-3 text-[15px] leading-relaxed text-error">
      {children}
    </p>
  );
}

export function PasosConectar({ slug, estado, guiaResico }: { slug: string; estado: EstadoConexion; guiaResico: boolean }) {
  const { datos, sello, manifiesto, lista, live } = estado;
  const hechos = [datos, sello, manifiesto, live];
  const actual = hechos.indexOf(false);
  const props = (i: number) => ({ n: i + 1, hecho: hechos[i], abierto: i === actual, espera: actual !== -1 && i > actual });

  return (
    <section className="mt-8 rounded-3xl bg-surface p-5 ring-1 ring-border sm:p-7" aria-labelledby="conectar-titulo">
      <h2 id="conectar-titulo" className="text-[19px] font-semibold tracking-tight text-ink">
        {live ? 'Tu negocio ya hace facturas reales' : 'Conecta tu negocio para hacer facturas'}
      </h2>
      <p className="mt-1 text-[15px] leading-relaxed text-muted">
        {live
          ? 'Aquí cambias tus datos del SAT o subes tu sello nuevo cuando se venza.'
          : 'Son cuatro pasos y se hace una sola vez. Puedes dejarlo a medias y seguir después.'}
      </p>

      <ol className="mt-5 flex flex-col gap-3">
        <Paso {...props(0)} titulo="Tus datos del SAT" resumen={datos ? estado.legal.razon_social : undefined}>
          <FormDatos slug={slug} legal={estado.legal} hecho={datos} />
        </Paso>
        <Paso {...props(1)} titulo="Tu sello digital" resumen={sello ? resumenSello(estado) : undefined}>
          <FormSello slug={slug} estado={estado} guiaResico={guiaResico} />
        </Paso>
        <Paso {...props(2)} titulo="Firmar la carta manifiesto">
          <Carta slug={slug} rfc={estado.rfc} hecha={manifiesto} />
        </Paso>
        <Paso {...props(3)} titulo="Activar las facturas reales">
          <Activar slug={slug} estado={estado} lista={lista} />
        </Paso>
      </ol>
    </section>
  );
}

function Paso({
  n,
  titulo,
  resumen,
  hecho,
  abierto,
  espera,
  children,
}: {
  n: number;
  titulo: string;
  resumen?: string;
  hecho: boolean;
  abierto: boolean;
  /** Antes va otro paso. */
  espera: boolean;
  children: React.ReactNode;
}) {
  const marca = hecho ? (
    <CheckAnimado />
  ) : (
    <span
      aria-hidden="true"
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold tabular-nums ${
        abierto ? 'bg-primary text-[rgb(var(--color-cta-fg))]' : 'text-muted ring-2 ring-ink/20'
      }`}
    >
      {n}
    </span>
  );
  const cabeza = (
    <>
      {marca}
      <span className="min-w-0 flex-1">
        <span className={`block text-[16px] font-semibold leading-snug ${espera && !hecho ? 'text-muted' : 'text-ink'}`}>{titulo}</span>
        {resumen && <span className="block break-words text-[13px] text-muted">{resumen}</span>}
      </span>
      {abierto && <Chip tono="warning">Falta</Chip>}
      {hecho && (
        <>
          <span className="sr-only">Listo. Toca para ver o cambiar.</span>
          <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </>
      )}
    </>
  );
  const marco = `rounded-2xl ring-1 ${abierto ? 'ring-2 ring-primary/40' : 'ring-border'}`;

  if (espera && !hecho) {
    return (
      <li className={`${marco} flex min-h-14 items-center gap-3 px-4 py-3`}>
        {cabeza}
      </li>
    );
  }
  return (
    <li className={marco}>
      <details open={abierto} className="group">
        <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-3 rounded-2xl px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 [&::-webkit-details-marker]:hidden">
          {cabeza}
        </summary>
        <div className="border-t border-border px-4 pb-5 pt-4">{children}</div>
      </details>
    </li>
  );
}

// ── Paso 1 ──────────────────────────────────────────────────────────

const OPCIONALES: [keyof FormDatosFiscales, string, string][] = [
  ['calle', 'Calle', 'Ej. 20 de Noviembre'],
  ['exterior', 'Número', 'Ej. 305'],
  ['interior', 'Número interior', 'Ej. 2'],
  ['colonia', 'Colonia', 'Ej. Centro'],
  ['ciudad', 'Ciudad', 'Ej. Durango'],
  ['municipio', 'Municipio', 'Ej. Durango'],
  ['estado', 'Estado', 'Ej. Durango'],
  ['telefono', 'Teléfono', 'Ej. 618 123 4567'],
  ['correo', 'Correo para dudas', 'Ej. hola@minegocio.com'],
];

function FormDatos({ slug, legal, hecho }: { slug: string; legal: EstadoConexion['legal']; hecho: boolean }) {
  const { enviando, error, enviar } = useEnviar();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        enviar(() => guardarDatosAction(slug, fd), () => toast('Datos guardados'));
      }}
    >
      <p className="text-[15px] leading-relaxed text-muted">
        Cópialos de tu constancia de situación fiscal. Con estos datos salen todas tus facturas.
      </p>
      <FormField label="Nombre de tu negocio" hint="Como lo conocen tus clientes.">
        <Input name="nombre" defaultValue={legal.nombre} required maxLength={100} className={CAMPO} />
      </FormField>
      <FormField label="Tu nombre o razón social ante el SAT" hint="Igualito a tu constancia. Si es empresa, sin el «S.A. de C.V.» del final.">
        <Input name="razon_social" defaultValue={legal.razon_social} required minLength={2} maxLength={100} placeholder="Ej. MARIA GOMEZ ALVAREZ" autoComplete="off" className={`${CAMPO} uppercase placeholder:normal-case`} />
      </FormField>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <FormField label="Tipo de contribuyente" hint="Viene en tu constancia, en «Regímenes».">
            <Select name="regimen" defaultValue={legal.regimen ?? ''} required className={CAMPO}>
              <option value="" disabled>
                Elige uno
              </option>
              {REGIMENES_EMISOR.map((r) => (
                <option key={r.clave} value={r.clave}>
                  {r.texto}
                </option>
              ))}
            </Select>
          </FormField>
          <HelpTip title="¿Qué es el tipo de contribuyente?" label="¿Cuál elijo?">
            Es la forma en que pagas impuestos (el SAT le dice «régimen fiscal»). Si tienes un negocio chico a tu nombre, casi
            siempre es RESICO o Actividad empresarial. Copia el que diga tu constancia.
          </HelpTip>
        </div>
        <FormField label="Código postal" hint="El de tu constancia, aunque tu local esté en otro lado.">
          <Input name="cp" defaultValue={legal.cp} required pattern="\d{5}" title="5 números" maxLength={5} inputMode="numeric" placeholder="Ej. 34000" className={CAMPO} />
        </FormField>
      </div>
      <details>
        <summary className={`${ENLACE} cursor-pointer`}>Más opciones: dirección y contacto</summary>
        <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {OPCIONALES.map(([name, label, placeholder]) => (
            <FormField key={name} label={label} optional>
              <Input name={name} type={name === 'correo' ? 'email' : 'text'} defaultValue={legal[name]} placeholder={placeholder} maxLength={100} className={CAMPO} />
            </FormField>
          ))}
        </div>
      </details>
      <Problema>{error}</Problema>
      <Button type="submit" isLoading={enviando} className="min-h-12 text-[15px] font-semibold sm:self-start">
        {enviando ? 'Guardando…' : hecho ? 'Guardar cambios' : 'Guardar mis datos'}
      </Button>
    </form>
  );
}

// ── Paso 2 ──────────────────────────────────────────────────────────

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });

function resumenSello({ rfc, venceSello }: EstadoConexion): string {
  return [rfc && `RFC ${rfc}`, venceSello && `vence el ${fecha(venceSello)}`].filter(Boolean).join(' · ') || 'Guardado';
}

const ARCHIVO =
  'block w-full rounded-2xl border border-border bg-surface p-2 text-[15px] text-ink file:mr-3 file:min-h-11 file:rounded-full file:border-0 file:bg-ink/[0.07] file:px-4 file:text-[15px] file:font-semibold file:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

function FormSello({ slug, estado, guiaResico }: { slug: string; estado: EstadoConexion; guiaResico: boolean }) {
  const { enviando, error, enviar } = useEnviar();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        enviar(
          () => subirSelloAction(slug, fd),
          (r) => {
            form.reset();
            toast(r.rfc ? `Sello guardado. Es del RFC ${r.rfc}` : 'Sello guardado');
          }
        );
      }}
    >
      {estado.sello && (
        <p className="rounded-2xl bg-success-soft px-4 py-3 text-[15px] leading-relaxed text-ink">
          {estado.rfc ? (
            <>
              Tu sello es del RFC <strong className="font-semibold">{estado.rfc}</strong>. Revisa que sea el tuyo, letra por
              letra. Si no, sube el correcto aquí abajo.
            </>
          ) : (
            'Tu sello ya está guardado. Si lo renovaste, sube el nuevo aquí abajo.'
          )}
        </p>
      )}
      <div className="text-[15px] leading-relaxed text-muted">
        Son dos archivos del SAT, uno termina en <strong className="text-ink">.cer</strong> y otro en{' '}
        <strong className="text-ink">.key</strong>, más la contraseña que les pusiste.
        <HelpTip title="¿Qué es el sello digital?" label="¿Qué es y cómo lo saco?">
          Es como tu firma, pero solo para facturas (el SAT le dice CSD). Se pide gratis en el portal del SAT con tu e.firma y
          dura 4 años. Si un contador te lleva las cuentas, casi seguro ya lo tiene: pídeselo.
        </HelpTip>
        <div className="flex flex-wrap gap-x-5">
          {guiaResico && (
            <Link href="/dashboard/resico#tramites-titulo" className={ENLACE}>
              Ver el paso a paso
            </Link>
          )}
          <a href={SAT_SELLO} target="_blank" rel="noopener noreferrer" className={ENLACE}>
            Pedirlo en el SAT <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
      <p className="rounded-2xl bg-warning-soft px-4 py-3 text-[15px] leading-relaxed text-ink">
        <strong className="font-semibold">No subas tu e.firma.</strong> Se parece mucho, pero es otra cosa. El .key del sello
        empieza con «CSD»; el de la e.firma dice «FIEL». En Bicho nunca te vamos a pedir tu e.firma.
      </p>
      <FormField label="Archivo .cer">
        <input name="cer" type="file" accept=".cer" required className={ARCHIVO} />
      </FormField>
      <FormField label="Archivo .key">
        <input name="key" type="file" accept=".key" required className={ARCHIVO} />
      </FormField>
      <FormField label="Contraseña del sello" hint="La que inventaste al pedirlo. No es la del portal del SAT.">
        <Input name="password" type="password" required maxLength={256} autoComplete="off" className={CAMPO} />
      </FormField>
      <p className="text-[13px] leading-relaxed text-muted">
        Bicho no guarda tus archivos ni tu contraseña: pasan directo a Facturapi, la empresa con la que se hacen tus facturas
        ante el SAT.
      </p>
      <Problema>{error}</Problema>
      <Button type="submit" isLoading={enviando} className="min-h-12 text-[15px] font-semibold sm:self-start">
        {enviando ? 'Subiendo…' : estado.sello ? 'Cambiar mi sello' : 'Subir mi sello'}
      </Button>
    </form>
  );
}

// ── Paso 3 ──────────────────────────────────────────────────────────

function Carta({ slug, rfc, hecha }: { slug: string; rfc: string | null; hecha: boolean }) {
  const { enviando, error, enviar } = useEnviar();
  if (hecha) return <p className="text-[15px] leading-relaxed text-muted">Ya está firmada. No tienes que hacer nada más.</p>;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[15px] leading-relaxed text-muted">
        Es un permiso que pide el SAT para que tus facturas se puedan registrar por internet. Se firma una sola vez, en la
        página de Facturapi, con tu e.firma{rfc ? ` del RFC ${rfc}` : ''}.
      </p>
      <p className="rounded-2xl bg-warning-soft px-4 py-3 text-[15px] leading-relaxed text-ink">
        Aquí sí se usa tu e.firma, pero <strong className="font-semibold">solo en la página de Facturapi</strong>, que se abre
        aparte. En Bicho nunca te la pedimos, ni por mensaje.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <a
          href={CARTA}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-[rgb(var(--color-cta-fg))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
        >
          Ir a firmar <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
        <Button
          type="button"
          variant="outline"
          isLoading={enviando}
          className="min-h-12 text-[15px]"
          onClick={() =>
            enviar(
              () => revisarConexionAction(slug),
              (r) => (r.manifiesto ? toast('Carta firmada') : toast('Todavía no aparece firmada. Espera un momento y revisa otra vez.', 'error'))
            )
          }
        >
          {enviando ? 'Revisando…' : 'Ya la firmé, revisar'}
        </Button>
      </div>
      <Problema>{error}</Problema>
    </div>
  );
}

// ── Paso 4 ──────────────────────────────────────────────────────────

function Activar({ slug, estado, lista }: { slug: string; estado: EstadoConexion; lista: boolean }) {
  const { enviando, error, enviar } = useEnviar();
  if (estado.live) {
    return <p className="text-[15px] leading-relaxed text-muted">Cada factura que haces ya es de verdad y llega al SAT.</p>;
  }
  if (estado.faltaLogo && !lista) {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          enviar(() => subirLogoAction(slug, fd), () => toast('Logo guardado'));
        }}
      >
        <FormField label="Falta tu logo" hint="Sale en tus facturas. En JPG o PNG, de menos de 2 MB.">
          <input name="logo" type="file" accept="image/jpeg,image/png" required className={ARCHIVO} />
        </FormField>
        <Problema>{error}</Problema>
        <Button type="submit" isLoading={enviando} className="min-h-12 text-[15px] font-semibold sm:self-start">
          {enviando ? 'Subiendo…' : 'Subir mi logo'}
        </Button>
      </form>
    );
  }
  if (!lista) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-[15px] leading-relaxed text-muted">
          Ya hiciste tu parte. Facturapi todavía está revisando tus datos; espera un momento y vuelve a revisar.
        </p>
        <Problema>{error}</Problema>
        <Button type="button" variant="outline" isLoading={enviando} className="min-h-12 text-[15px] sm:self-start" onClick={() => enviar(() => revisarConexionAction(slug), () => toast('Revisado'))}>
          {enviando ? 'Revisando…' : 'Revisar otra vez'}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[15px] leading-relaxed text-muted">
        Todo listo. Si quieres practicar, haz primero una factura de prueba: no le llega al SAT. Cuando actives las reales, las
        de prueba se quedan marcadas y esas cotizaciones se pueden volver a facturar.
      </p>
      <Problema>{error}</Problema>
      <ConfirmForm
        action={() => enviar(() => activarAction(slug), () => toast('Listo: tus facturas ya son reales'))}
        triggerVariant="primary"
        triggerClassName={`min-h-12 w-full text-[15px] font-semibold sm:w-auto ${enviando ? 'pointer-events-none opacity-60' : ''}`}
        confirmTitle="¿Activar las facturas reales?"
        confirmMessage={`Desde ahora cada factura se registra en el SAT a nombre de ${estado.legal.razon_social ?? 'tu negocio'}${estado.rfc ? `, RFC ${estado.rfc}` : ''}. Revisa que sean tus datos.`}
        confirmLabel="Sí, activar"
        dismissLabel="Todavía no"
      >
        {enviando ? 'Activando…' : 'Activar facturas reales'}
      </ConfirmForm>
    </div>
  );
}
