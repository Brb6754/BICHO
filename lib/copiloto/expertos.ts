// Hub de expertos del copiloto: la lista CERRADA de enfoques. Este archivo
// lo importa también el cliente (nombres, sugerencias), así que aquí no va
// texto de prompt: los bloques viven en esquema.ts, del lado del servidor.

export const EXPERTOS = [
  {
    id: 'general',
    nombre: 'General',
    linea: 'De todo un poco, con tus datos.',
    sugerencias: [
      '¿Cuántas citas tuve esta semana?',
      '¿Qué servicio me piden más este mes?',
      '¿Qué clientas no han vuelto en dos meses?',
      '¿Qué cotizaciones vencen esta semana?',
      '¿Qué reuniones tengo mañana y con quién?',
      '¿Quién se quejó del precio?',
    ],
  },
  {
    id: 'finanzas',
    nombre: 'Finanzas y precios',
    linea: 'Precios, ingresos y en qué se te va el dinero.',
    sugerencias: [
      '¿Cuánto vendí este mes contra el pasado?',
      '¿Mis precios están bien o debería subirlos?',
      '¿Cuánto dinero perdí por citas que no llegaron?',
    ],
  },
  {
    id: 'marketing',
    nombre: 'Marketing y redes',
    linea: 'Promos, contenido y que tus clientas regresen.',
    sugerencias: [
      '¿Qué promo hago para los días flojos?',
      'Dame 3 ideas de reels con mis servicios',
      '¿A quién le mando un mensaje para que regrese?',
    ],
  },
  {
    id: 'ventas',
    nombre: 'Ventas y clientes',
    linea: 'Cotizaciones, seguimiento y cerrar más.',
    sugerencias: [
      '¿Qué cotizaciones debo seguir hoy?',
      '¿Quiénes son mis mejores clientes?',
      '¿Cómo le contesto a quien dice que está caro?',
    ],
  },
  {
    id: 'operaciones',
    nombre: 'Operaciones y equipo',
    linea: 'Agenda, horarios y quién atiende qué.',
    sugerencias: [
      '¿Qué días y horas tengo más citas?',
      '¿Quién de mi equipo atiende más?',
      '¿Cómo bajo las citas que no llegan?',
    ],
  },
  {
    id: 'impuestos',
    nombre: 'Impuestos y SAT',
    linea: 'RESICO, facturas e IVA. No sustituye a tu contador.',
    sugerencias: [
      '¿Me conviene el RESICO?',
      '¿Cuándo tengo que dar factura?',
      '¿Cuánto IVA traen mis cotizaciones de este mes?',
    ],
  },
] as const;

export type ExpertoId = (typeof EXPERTOS)[number]['id'];
export type Experto = (typeof EXPERTOS)[number];

/** Trust boundary: lo que llegue del cliente se vuelve un id conocido o 'general'. */
export function expertoValido(v: unknown): ExpertoId {
  return EXPERTOS.find((e) => e.id === v)?.id ?? 'general';
}

export function expertoPorId(id: ExpertoId): Experto {
  return EXPERTOS.find((e) => e.id === id) ?? EXPERTOS[0];
}
