// Botón oficial de Google (guía de marca de Wallet, es-419). Google pide
// usar su imagen tal cual: no cambiarle colores, texto ni proporción.

export function GoogleWalletBoton({ href }: { href: string }) {
  return (
    <a
      href={href}
      rel="nofollow"
      className="inline-block rounded-full transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1F1F]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/google-wallet-es419.svg" alt="Agregar a la Billetera de Google" className="h-auto w-full max-w-[363px]" />
    </a>
  );
}
