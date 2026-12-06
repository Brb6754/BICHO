import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { fakeDb } from './agente/fakeDb';
import { TOPE_AVISOS_WHATSAPP_MES } from '@/lib/billing/planes';
import { toE164Mx, sendBookingWhatsApp } from './send';

const { dbActual } = vi.hoisted(() => ({ dbActual: { db: null as unknown } }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => dbActual.db }));

// Phone numbers arrive as people type them. Every one of these shapes is
// something a real customer has put in a form.
describe('toE164Mx', () => {
  it('adds the country code to a 10-digit local number', () => {
    expect(toE164Mx('618 123 4567')).toBe('526181234567');
    expect(toE164Mx('6181234567')).toBe('526181234567');
    expect(toE164Mx('(618) 123-4567')).toBe('526181234567');
  });

  it('keeps a number that already carries 52', () => {
    expect(toE164Mx('+52 618 123 4567')).toBe('526181234567');
  });

  it('normalises the old 521 mobile prefix to the same number', () => {
    // Otherwise the same person shows up twice in the message log.
    expect(toE164Mx('5216181234567')).toBe('526181234567');
  });

  it('refuses what cannot be dialled instead of sending into the void', () => {
    expect(toE164Mx('')).toBeNull();
    expect(toE164Mx('1234')).toBeNull();
    expect(toE164Mx('no tengo')).toBeNull();
  });
});

describe('tope mensual de avisos', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    process.env.WHATSAPP_ACCESS_TOKEN = 'token-de-prueba';
    process.env.WHATSAPP_PHONE_NUMBER_ID = 'pnid-plataforma';
    process.env.WHATSAPP_TEMPLATE_CONFIRMATION = 'confirmacion_cita';
    fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: 'wamid-1' }] }) });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const enviadas = (tenantId: string, n: number) =>
    Array.from({ length: n }, () => ({ tenant_id: tenantId, status: 'sent', created_at: new Date().toISOString() }));
  const enviar = () =>
    sendBookingWhatsApp({
      tenantId: 'T-1',
      tenantName: 'Salón',
      whatsappEnabled: true,
      customerPhone: '618 123 4567',
      customerName: 'Ana',
      serviceName: 'Corte',
      startsAt: new Date().toISOString(),
      manageUrl: 'https://x/cita',
    });

  it('debajo del tope manda; los mensajes de otro negocio no cuentan', async () => {
    const { db, tablas } = fakeDb({ whatsapp_messages: [...enviadas('T-1', TOPE_AVISOS_WHATSAPP_MES - 1), ...enviadas('T-2', 50)] });
    dbActual.db = db;
    expect(await enviar()).toEqual({ status: 'sent' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(tablas.whatsapp_messages.filter((m) => m.tenant_id === 'T-1')).toHaveLength(TOPE_AVISOS_WHATSAPP_MES);
  });

  it('en el tope no llama a Meta y deja el motivo en el log', async () => {
    const { db, tablas } = fakeDb({ whatsapp_messages: enviadas('T-1', TOPE_AVISOS_WHATSAPP_MES) });
    dbActual.db = db;
    expect(await enviar()).toEqual({ status: 'skipped', reason: 'tope' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(tablas.whatsapp_messages.at(-1)).toMatchObject({ tenant_id: 'T-1', status: 'skipped', to_phone: '526181234567' });
    expect(String(tablas.whatsapp_messages.at(-1)?.error)).toContain('Tope mensual');
  });

  it('los envíos de meses anteriores no cuentan', async () => {
    const viejas = enviadas('T-1', TOPE_AVISOS_WHATSAPP_MES).map((m) => ({ ...m, created_at: '2020-01-15T12:00:00.000Z' }));
    const { db } = fakeDb({ whatsapp_messages: viejas });
    dbActual.db = db;
    expect(await enviar()).toEqual({ status: 'sent' });
  });
});
