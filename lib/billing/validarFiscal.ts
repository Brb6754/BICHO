// Validación de datos fiscales del receptor (CFDI 4.0) ANTES de mandarlos
// al PAC: lo que se puede revisar sin consultar al SAT. Que el RFC exista
// y coincida con nombre/CP solo lo sabe el SAT; eso lo dice Facturapi al
// timbrar y su mensaje se le enseña al dueño tal cual.

export type DatosFiscales = {
  rfc: string;
  razon_social: string;
  regimen: string;
  codigo_postal: string;
  uso_cfdi: string;
};

// Catálogo c_RegimenFiscal del SAT, por tipo de persona que lo puede tener.
const REGIMEN_FISICA = ['605', '606', '607', '608', '610', '611', '612', '614', '615', '616', '621', '625', '626'];
const REGIMEN_MORAL = ['601', '603', '610', '620', '622', '623', '624', '626'];

/** ¿Ese régimen lo puede tener ese tipo de persona? Sin RFC conocido, cualquiera del catálogo. */
export function regimenValido(regimen: string, persona: 'fisica' | 'moral' | null): boolean {
  return (persona !== 'moral' && REGIMEN_FISICA.includes(regimen)) || (persona !== 'fisica' && REGIMEN_MORAL.includes(regimen));
}

/** CFDI 4.0 pide la razón social tal cual la constancia, en mayúsculas y sin el régimen societario. */
export const normalizarRazonSocial = (s: unknown) => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');

/** Los regímenes de quien EMITE (el negocio), con el nombre que reconoce. Sin 605 ni 616: con esos no se factura. */
export const REGIMENES_EMISOR: { clave: string; texto: string }[] = [
  { clave: '626', texto: 'RESICO, Simplificado de Confianza (626)' },
  { clave: '612', texto: 'Actividad empresarial y profesional (612)' },
  { clave: '621', texto: 'Incorporación fiscal (621)' },
  { clave: '606', texto: 'Arrendamiento (606)' },
  { clave: '625', texto: 'Plataformas tecnológicas (625)' },
  { clave: '601', texto: 'General de ley, empresas (601)' },
  { clave: '603', texto: 'Personas morales sin fines de lucro (603)' },
  { clave: '620', texto: 'Sociedades cooperativas de producción (620)' },
  { clave: '622', texto: 'Agrícola, ganadero, silvícola y pesquero (622)' },
  { clave: '623', texto: 'Opcional para grupos de sociedades (623)' },
  { clave: '624', texto: 'Coordinados (624)' },
];

// c_UsoCFDI. Las deducciones personales (D01–D10) solo aplican a personas físicas.
const USOS = ['G01', 'G02', 'G03', 'I01', 'I02', 'I03', 'I04', 'I05', 'I06', 'I07', 'I08', 'S01', 'CP01', 'CN01'];
const USOS_SOLO_FISICA = ['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09', 'D10'];

// 3 letras (moral) o 4 (física), fecha AAMMDD y homoclave de 3.
const RE_RFC = /^([A-ZÑ&]{3,4})(\d{2})(\d{2})(\d{2})([A-Z0-9]{3})$/;

export function normalizarRfc(rfc: string): string {
  return String(rfc ?? '').toUpperCase().replace(/[\s-]/g, '');
}

export function tipoPersona(rfc: string): 'fisica' | 'moral' | null {
  const m = RE_RFC.exec(normalizarRfc(rfc));
  if (!m) return null;
  const [, , , mes, dia] = m;
  if (Number(mes) < 1 || Number(mes) > 12 || Number(dia) < 1 || Number(dia) > 31) return null;
  return m[1].length === 4 ? 'fisica' : 'moral';
}

/** Normaliza y devuelve la lista de problemas (vacía = válido). */
export function validarDatosFiscales(d: Partial<DatosFiscales>): { datos: DatosFiscales; errores: string[] } {
  const datos: DatosFiscales = {
    rfc: normalizarRfc(d.rfc ?? ''),
    razon_social: normalizarRazonSocial(d.razon_social),
    regimen: String(d.regimen ?? '').trim().slice(0, 3),
    codigo_postal: String(d.codigo_postal ?? '').replace(/\D/g, ''),
    uso_cfdi: String(d.uso_cfdi ?? '').trim().toUpperCase(),
  };
  const errores: string[] = [];
  const persona = tipoPersona(datos.rfc);
  if (!persona) errores.push('El RFC no tiene un formato válido (12 caracteres para empresa, 13 para persona).');
  if (datos.razon_social.length < 2 || datos.razon_social.length > 300) errores.push('Falta la razón social o el nombre como aparece en la constancia.');
  if (!/^\d{5}$/.test(datos.codigo_postal)) errores.push('El código postal fiscal debe tener 5 dígitos.');
  if (!regimenValido(datos.regimen, persona)) errores.push('El régimen fiscal no corresponde al tipo de RFC o no existe en el catálogo del SAT.');
  const usos = persona === 'moral' ? USOS : [...USOS, ...USOS_SOLO_FISICA];
  if (!usos.includes(datos.uso_cfdi)) errores.push('El uso de CFDI no es válido para este RFC.');
  return { datos, errores };
}
