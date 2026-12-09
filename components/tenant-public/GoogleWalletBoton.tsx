// Botón "Agregar a Google Wallet" con la forma de la guía de marca de
// Google (píldora negra, logo de Wallet, texto en una línea). No lleva
// los colores del negocio a propósito: Google pide que el botón se vea
// igual en todos lados.
// shortcut: el logo está dibujado aquí, no es el SVG oficial de Google;
// cambiarlo por el de la guía de marca de Wallet antes de pedir acceso
// de publicación en la consola (ver SETUP.md).

export function GoogleWalletBoton({ href }: { href: string }) {
  return (
    <a
      href={href}
      rel="nofollow"
      className="inline-flex h-12 items-center justify-center gap-3 rounded-full bg-[#1F1F1F] px-6 text-[15px] font-medium text-white transition hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1F1F] active:scale-[0.98]"
    >
      <svg viewBox="0 0 24 20" className="h-5 w-6 shrink-0" aria-hidden="true">
        <rect x="1" y="0" width="22" height="9" rx="2.5" fill="#4285F4" />
        <rect x="1" y="3.5" width="22" height="9" rx="2.5" fill="#34A853" />
        <rect x="1" y="7" width="22" height="9" rx="2.5" fill="#FBBC04" />
        <path d="M1 12.5c0-1.4 1.1-2.5 2.5-2.5H9l3 3 3-3h5.5c1.4 0 2.5 1.1 2.5 2.5v5c0 1.4-1.1 2.5-2.5 2.5h-17A2.5 2.5 0 0 1 1 17.5z" fill="#EA4335" />
      </svg>
      Agregar a Google Wallet
    </a>
  );
}
