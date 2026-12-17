import { notFound, redirect } from 'next/navigation';
import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { tokenValido } from '@/lib/lealtad/tarjeta';
import { actualizarPaseWallet, cargarPase } from '@/lib/wallet/pase';
import { googleWalletConfig, saveUrl } from '@/lib/wallet/google';

export const dynamic = 'force-dynamic';

// "Agregar a Google Wallet" de la tarjeta pública. Misma llave que la
// página: token + tenant del slug. Un token de otro negocio da 404, y el
// pase se arma solo con datos de ESE tenant (cargarPase filtra por él).
// El JWT se firma aquí, del lado servidor, y se redirige a Google.

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const cfg = googleWalletConfig();
  if (!cfg || !tokenValido(token)) notFound();

  const db = createAdminClient();
  const { data: tenant } = await db.from('tenants').select('id').eq('slug', slug).maybeSingle();
  if (!tenant) notFound();
  const { data: card } = await db
    .from('loyalty_cards')
    .select('id')
    .eq('token', token)
    .eq('tenant_id', tenant.id)
    .maybeSingle();
  if (!card) notFound();

  const pase = await cargarPase(tenant.id, card.id);
  if (!pase) notFound();
  // Si ya la tenía guardada, Google ignora los datos del JWT: hay que mandarle el cambio aparte.
  after(() => actualizarPaseWallet(tenant.id, card.id));
  redirect(saveUrl(cfg, pase));
}
