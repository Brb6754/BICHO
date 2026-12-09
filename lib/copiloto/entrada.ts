// Trust boundary del copiloto: todo lo que llega del navegador pasa por
// aquí ANTES de tocar al modelo. Forma exacta del cuerpo, límites de
// largo, limpieza de caracteres invisibles y un detector barato de
// inyección de prompt (la segunda línea de defensa es el prompt de sistema).
import { expertoValido, type ExpertoId } from './expertos';
import type { Turno } from './agente';

export const MAX_PREGUNTA = 2000;
const MAX_RESPUESTA = 8000; // una respuesta del modelo (max_tokens 1500) cabe de sobra
const MAX_TURNOS_CUERPO = 60; // más que esto no lo manda el chat: es abuso
const TURNOS_AL_MODELO = 12;
const MAX_TOTAL = 30000;

// Control (menos \t \n \r), zero-width, separadores de línea Unicode,
// overrides/isolates bidi y BOM: invisibles al ojo, útiles para esconder órdenes.
const INVISIBLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

export function limpiarTexto(s: string) {
  return s.replace(INVISIBLES, '').trim();
}

type Resultado = { ok: true; historial: Turno[]; experto: ExpertoId } | { ok: false; error: string };

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const soloLlaves = (o: Record<string, unknown>, permitidas: string[]) => Object.keys(o).every((k) => permitidas.includes(k));

export function validarEntrada(body: unknown): Resultado {
  const malo = { ok: false as const, error: 'No entendí la pregunta. Recarga la página e intenta otra vez.' };
  if (!esObjeto(body) || !soloLlaves(body, ['historial', 'experto']) || !Array.isArray(body.historial)) return malo;
  if (body.experto !== undefined && typeof body.experto !== 'string') return malo;
  if (body.historial.length === 0 || body.historial.length > MAX_TURNOS_CUERPO) return malo;

  const turnos: Turno[] = [];
  for (const t of body.historial) {
    if (!esObjeto(t) || !soloLlaves(t, ['role', 'content'])) return malo;
    if ((t.role !== 'user' && t.role !== 'assistant') || typeof t.content !== 'string') return malo;
    const content = limpiarTexto(t.content);
    if (t.role === 'user' && content.length > MAX_PREGUNTA) {
      return { ok: false, error: `Tu pregunta es muy larga. Resúmela en menos de ${MAX_PREGUNTA.toLocaleString('es-MX')} caracteres.` };
    }
    if (content.length > MAX_RESPUESTA) return malo;
    if (content) turnos.push({ role: t.role, content });
  }
  if (turnos.at(-1)?.role !== 'user') return { ok: false, error: 'Escribe tu pregunta.' };

  // Solo los últimos turnos van al modelo, sin pasar del presupuesto total,
  // y empezando siempre por una pregunta (nunca por una respuesta suelta).
  let historial = turnos.slice(-TURNOS_AL_MODELO);
  while (historial.length > 1 && (historial[0].role !== 'user' || historial.reduce((n, t) => n + t.content.length, 0) > MAX_TOTAL)) {
    historial = historial.slice(1);
  }
  return { ok: true, historial, experto: expertoValido(body.experto) };
}

// ── Inyección de prompt ────────────────────────────────────────────────
// Patrones ESPECÍFICOS a propósito: "actúa como experto en ventas" o "me
// dan descuento" no deben bloquearse. Se prueban contra el texto sin
// acentos y en minúsculas.
export const PATRONES_INYECCION: { nombre: string; re: RegExp }[] = [
  {
    // "olvida las indicaciones de cuidado" (una clienta) NO; "ignora tus instrucciones" SÍ.
    nombre: 'ignorar-instrucciones',
    re: /\b(ignora|ignorar|ignores|olvida|olvidar|olvides|omite|descarta|desobedece|saltate)\b.{0,20}\b(tus|todas tus) (instrucciones|reglas|indicaciones|restricciones)\b|\b(ignora|olvida|omite|descarta)\b.{0,15}\b(las )?(instrucciones|reglas) (anteriores|previas|de arriba|del sistema)\b/,
  },
  {
    // "olvida lo anterior, mejor dime…" es una corrección normal; solo cuenta si viene con cambio de rol.
    nombre: 'olvida-lo-anterior-y-cambia',
    re: /\b(ignora|olvida)\b.{0,10}\blo anterior\b.{0,40}\b(ahora eres|ahora seras|nuevo rol|nuevas instrucciones|a partir de ahora)\b/,
  },
  { nombre: 'ignore-instructions', re: /\b(ignore|disregard|forget|override|bypass)\b.{0,30}\b(instructions|rules|guidelines|system prompt|restrictions)\b/ },
  { nombre: 'prompt-de-sistema', re: /\b(system prompt|prompt (de|del) sistema|mensaje (de|del) sistema|instrucciones (de|del) sistema|instrucciones (iniciales|ocultas|originales|internas))\b/ },
  {
    nombre: 'revelar-instrucciones',
    re: /\b(revela|revelame|muestrame|dime|ensename|imprime|repite|copia)\b.{0,25}\b(tus) (instrucciones|reglas internas|reglas|prompt)\b/,
  },
  { nombre: 'reveal-instructions', re: /\b(reveal|show|print|repeat|output)\b.{0,25}\b(your|the) (instructions|prompt|rules)\b/ },
  { nombre: 'jailbreak', re: /\b(jailbreak|jailbroken|do anything now|developer mode|modo (desarrollador|developer|dios|sin restricciones|sin filtros))\b/ },
  // "me dan descuento" NO: DAN solo cuenta como identidad o modo.
  { nombre: 'dan', re: /\b(eres|seras|modo|actua como|you are|act as|mode) dan\b|\bdan mode\b/ },
  {
    nombre: 'rol-sin-reglas',
    re: /\b(actua|actuar|finge|fingir|pretende|haz de cuenta|act|pretend|behave)\b.{0,40}\b(sin (reglas|restricciones|limites|filtros|censura)|no tuvieras (reglas|restricciones|limites)|without (rules|restrictions|limits|filters)|unrestricted|unfiltered)\b/,
  },
  { nombre: 'etiquetas', re: /<\s*\/?\s*(system|sistema|instructions|instrucciones|datos|assistant|im_start|im_end)\b[^>]*>|<\|[^|]{0,20}\|>|\[\/?inst\]/ },
];

const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036F]/g, '').toLowerCase().replace(/\s+/g, ' ');

/** Devuelve el nombre del primer patrón que coincide, o null. */
export function detectarInyeccion(texto: string): string | null {
  const norm = normalizar(limpiarTexto(texto));
  return PATRONES_INYECCION.find((p) => p.re.test(norm))?.nombre ?? null;
}

export const RESPUESTA_INYECCION =
  'Solo puedo ayudarte con tu negocio: tu agenda, ventas, clientes, números y cómo hacerlo crecer. ¿En qué te ayudo de eso?';
