import { qrPath } from '@/lib/menu/qr';

// QR dibujado en el servidor (SVG, sin JS). Fondo blanco con zona de
// silencio de 4 módulos, la que pide el estándar para que cualquier
// cámara lo lea aunque el papel de alrededor tenga color.
export function Qr({ texto, color, className }: { texto: string; color: string; className?: string }) {
  const { n, d } = qrPath(texto);
  const m = 4;
  return (
    <svg viewBox={`${-m} ${-m} ${n + 2 * m} ${n + 2 * m}`} className={className} role="img" aria-label={`Código QR de ${texto}`} shapeRendering="crispEdges">
      <rect x={-m} y={-m} width={n + 2 * m} height={n + 2 * m} fill="#fff" />
      <path d={d} fill={color} />
    </svg>
  );
}
