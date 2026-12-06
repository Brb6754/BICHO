import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '@/lib/whatsapp/agente/fakeDb';

// El recordatorio de cita ya no depende de "Clientes que regresan": un
// negocio Esencial (sin regresan_enabled) también lo recibe, una sola vez.

const { dbActual, wa, correo } = vi.hoisted(() => ({
  dbActual: { db: null as unknown },
  wa: vi.fn(),
  correo: vi.fn(),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => dbActual.db }));
vi.mock('@/lib/whatsapp/send', () => ({ sendBookingWhatsApp: wa }));
vi.mock('@/lib/email/sendBookingConfirmation', () => ({ sendBookingConfirmation: correo }));

import { GET } from './route';

const enHoras = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
const esencial = { name: 'Uñas Esencial', slug: 'unas', timezone: 'America/Mexico_City', accent_color: null, plan: 'esencial', whatsapp_enabled: true };

function cita(over: Record<string, unknown> = {}) {
  return {
    id: 'B1',
    tenant_id: 'T-1',
    status: 'confirmed',
    starts_at: enHoras(20),
    created_at: enHoras(-48),
    reminder_sent_at: null,
    kind: null,
    customers: { name: 'Ana', phone: '6181234567', email: 'ana@example.com' },
    service_types: { name: 'Gelish' },
    tenants: esencial,
    ...over,
  };
}

const pedir = () => GET(new Request('https://x/api/cron/recordatorios', { headers: { authorization: 'Bearer secreto' } }));

beforeEach(() => {
  process.env.CRON_SECRET = 'secreto';
  process.env.WHATSAPP_TEMPLATE_REMINDER = 'recordatorio_cita';
  wa.mockReset().mockResolvedValue({ status: 'sent' });
  correo.mockReset().mockResolvedValue(undefined);
});

describe('cron de recordatorios', () => {
  it('negocio Esencial recibe recordatorio por WhatsApp, una sola vez', async () => {
    const { db, tablas } = fakeDb({ bookings: [cita(), cita({ id: 'B2', kind: 'reunion' })] });
    dbActual.db = db;

    expect(await (await pedir()).json()).toMatchObject({ ok: true, revisadas: 1, whatsapp: 1 });
    expect(wa).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'T-1', bookingId: 'B1', kind: 'reminder' }));
    expect(tablas.bookings[0].reminder_sent_at).toBeTruthy();
    expect(tablas.bookings[1].reminder_sent_at).toBeNull();

    // Segunda corrida: ya reclamada, no se duplica.
    expect(await (await pedir()).json()).toMatchObject({ revisadas: 0, whatsapp: 0 });
    expect(wa).toHaveBeenCalledTimes(1);
  });

  it('si WhatsApp no sale (tope, apagado), cae a correo', async () => {
    wa.mockResolvedValue({ status: 'skipped', reason: 'tope' });
    const { db } = fakeDb({ bookings: [cita()] });
    dbActual.db = db;
    expect(await (await pedir()).json()).toMatchObject({ whatsapp: 0, correo: 1 });
    expect(correo).toHaveBeenCalledWith(expect.objectContaining({ customerEmail: 'ana@example.com', kind: 'reminder' }));
  });

  it('sin secreto correcto no manda nada', async () => {
    const res = await GET(new Request('https://x/api/cron/recordatorios'));
    expect(res.status).toBe(401);
    expect(wa).not.toHaveBeenCalled();
  });
});
