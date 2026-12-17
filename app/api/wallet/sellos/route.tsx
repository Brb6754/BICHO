import { ImageResponse } from 'next/og';
import { contrastRatio, darkenHex, lightenHex, readableFgRgb, withAlpha } from '@/lib/branding/colors';
import { ALTO, ANCHO, disposicion, leerSellos } from '@/lib/wallet/imagenes';

// Edge por lo mismo que app/og/route.tsx: en Node, next/og carga sharp.
export const runtime = 'edge';

// El banner de sellos del pase (heroImage de Google Wallet). Pública y sin
// base de datos: solo dibuja lo que dice la URL, ya acotado por leerSellos.

// Los mismos íconos de la tarjeta pública (lucide check y gift). Van como
// paths porque satori no ejecuta los componentes de lucide-react.
const CHECK = ['M20 6 9 17l-5-5'];
const GIFT = [
  'M12 7v14',
  'M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8',
  'M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5',
  'M4 7h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z',
];

const rgb = (triplet: string) => `rgb(${triplet.split(' ').join(', ')})`;

/** El acento del negocio, aclarado u oscurecido solo lo necesario para verse sobre el fondo. */
function visible(acento: string, fondo: string, claro: boolean): string {
  let c = acento;
  for (let i = 10; i <= 255 && contrastRatio(c, fondo) < 3; i += 10) c = claro ? lightenHex(acento, i) : darkenHex(acento, i);
  return c;
}

export async function GET(req: Request) {
  const { n, de, fondo, acento } = leerSellos(new URL(req.url).searchParams);
  const completa = n === de;
  const tinta = rgb(readableFgRgb(fondo));
  const sello = visible(acento, fondo, tinta === 'rgb(255, 255, 255)');
  const palomita = rgb(readableFgRgb(sello));

  const icono = (trazos: string[], x: number, y: number, lado: number, color: string, grosor: number) => (
    <g transform={`translate(${x - lado / 2} ${y - lado / 2}) scale(${lado / 24})`} fill="none" stroke={color} strokeWidth={grosor} strokeLinecap="round" strokeLinejoin="round">
      {trazos.map((d) => (
        <path key={d} d={d} />
      ))}
    </g>
  );

  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: '100%', height: '100%', background: fondo }}>
        <svg width={ANCHO} height={ALTO} viewBox={`0 0 ${ANCHO} ${ALTO}`}>
          {disposicion(de).map(({ x, y, r }, i) => {
            const premio = i === de - 1;
            const trazo = Math.max(3, r * 0.05);
            if (premio) {
              return (
                <g key={i}>
                  {completa && <circle cx={x} cy={y} r={r * 1.13} fill="none" stroke={sello} strokeWidth={trazo * 1.4} />}
                  <circle cx={x} cy={y} r={completa ? r : r - trazo / 2} fill={completa ? tinta : withAlpha(sello, 0.22)} stroke={completa ? 'none' : sello} strokeWidth={trazo} />
                  {icono(GIFT, x, y, r * 0.98, completa ? fondo : tinta, 1.9)}
                </g>
              );
            }
            if (i < n) {
              return (
                <g key={i}>
                  <circle cx={x} cy={y} r={r} fill={sello} />
                  {icono(CHECK, x, y + r * 0.02, r * 1.05, palomita, 2.8)}
                </g>
              );
            }
            // Rayas exactas: un número entero de ellas por vuelta, para que no quede una cortada.
            const ri = r - trazo / 2;
            const raya = (2 * Math.PI * ri) / 22;
            return (
              <circle key={i} cx={x} cy={y} r={ri} fill={withAlpha(tinta, 0.05)} stroke={withAlpha(tinta, 0.55)} strokeWidth={trazo} strokeLinecap="round" strokeDasharray={`${raya * 0.5} ${raya * 0.5}`} />
            );
          })}
        </svg>
      </div>
    ),
    { width: ANCHO, height: ALTO, headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } }
  );
}
