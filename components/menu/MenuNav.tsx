'use client';

import { useEffect, useRef, useState } from 'react';

// La barra de secciones del menú (/menu): pegada arriba, se desliza de
// lado, y marca la sección que estás leyendo. Sin JS sigue funcionando
// como anclas normales; esto solo agrega el "estás aquí".
export function MenuNav({
  secciones,
  activoStyle,
  fondo,
}: {
  secciones: { id: string; nombre: string }[];
  activoStyle: React.CSSProperties;
  /** El papel del negocio con transparencia (modo claro); sin él, el token paper (modo oscuro). */
  fondo?: string;
}) {
  const [activa, setActiva] = useState(secciones[0]?.id);
  const barra = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // La sección que cruza la franja de arriba de la pantalla es la que se lee.
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((e) => e.isIntersecting);
        if (visible) setActiva(visible.target.id);
      },
      { rootMargin: '-20% 0px -75% 0px' }
    );
    for (const s of secciones) {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, [secciones]);

  useEffect(() => {
    // Lleva la pestaña activa a la vista dentro de la barra, sin mover la página.
    const cont = barra.current;
    const el = cont?.querySelector<HTMLElement>(`[data-sec="${activa}"]`);
    if (!cont || !el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cont.scrollTo({ left: el.offsetLeft - cont.clientWidth / 2 + el.clientWidth / 2, behavior: reduce ? 'auto' : 'smooth' });
  }, [activa]);

  return (
    <nav
      aria-label="Secciones del menú"
      className={`sticky top-0 z-20 border-b border-border backdrop-blur-md ${fondo ? '' : 'bg-paper/85'}`}
      style={fondo ? { backgroundColor: fondo } : undefined}
    >
      <div ref={barra} className="relative mx-auto flex max-w-2xl gap-1.5 overflow-x-auto px-4 py-2.5 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
        {secciones.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            data-sec={s.id}
            onClick={() => setActiva(s.id)}
            aria-current={activa === s.id ? 'true' : undefined}
            style={activa === s.id ? activoStyle : undefined}
            className={`inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-[14px] font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
              activa === s.id ? '' : 'text-muted hover:bg-ink/[0.05] hover:text-ink'
            }`}
          >
            {s.nombre}
          </a>
        ))}
      </div>
    </nav>
  );
}
