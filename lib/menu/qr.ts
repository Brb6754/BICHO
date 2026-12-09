import qrcode from 'qrcode-generator';

/**
 * Un QR como un solo `d` de SVG (un cuadrito por módulo oscuro), para
 * pintarlo en el servidor con el color que se quiera y sin JS en el
 * cliente. `n` = módulos por lado, sin margen: el margen (zona de
 * silencio) lo pone quien dibuja, con el viewBox.
 * Corrección M: aguanta un poco de mugre o una esquina doblada en la mesa.
 */
export function qrPath(texto: string): { n: number; d: string } {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  }
  return { n, d };
}
