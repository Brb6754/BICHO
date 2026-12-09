import qrcode from 'qrcode-generator';

// QR como SVG, calculado en el servidor (cero JS en el navegador). Un
// solo <path> con un cuadrito por módulo oscuro; margen de 4 módulos,
// el que pide la norma para que lo lea cualquier cámara.
export function QrSvg({ value, className, label }: { value: string; className?: string; label: string }) {
  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return (
    <svg viewBox={`0 0 ${n + 8} ${n + 8}`} className={className} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n + 8} height={n + 8} fill="#fff" />
      {/* Negro fijo a propósito: un QR con el color de la marca puede quedar sin contraste para la cámara. */}
      <path d={d} fill="#000" />
    </svg>
  );
}
