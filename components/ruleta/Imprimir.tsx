'use client';

import { Printer } from 'lucide-react';

export function Imprimir() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-[2.75rem] items-center gap-2 rounded-2xl bg-primary px-4 text-[15px] font-semibold text-[rgb(var(--color-cta-fg))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <Printer className="h-4 w-4" aria-hidden="true" />
      Imprimir
    </button>
  );
}
