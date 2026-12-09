'use client';

import { Printer } from 'lucide-react';

export function BotonImprimir({ style }: { style: React.CSSProperties }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      style={style}
      className="inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-[transform,filter] duration-150 hover:brightness-105 active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
    >
      <Printer className="h-4 w-4" aria-hidden="true" />
      Imprimir
    </button>
  );
}
