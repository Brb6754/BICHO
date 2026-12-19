import { afterEach, describe, expect, it, vi } from 'vitest';
import { esNuestro } from './logoPropio';
import { SITE_URL } from '@/lib/seo/sitio';

describe('esNuestro (filtro SSRF del logo)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('acepta el sitio y solo el Storage público propio', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
    expect(esNuestro(new URL('/demo/logo.webp', SITE_URL))).toBe(true);
    expect(esNuestro(new URL('https://abc.supabase.co/storage/v1/object/public/logos/x.webp'))).toBe(true);
    expect(esNuestro(new URL('https://abc.supabase.co/storage/v1/object/sign/logos/x.webp'))).toBe(false);
    expect(esNuestro(new URL('https://otro.supabase.co/storage/v1/object/public/logos/x.webp'))).toBe(false);
    expect(esNuestro(new URL('http://169.254.169.254/latest/meta-data'))).toBe(false);
  });

  it('sin Supabase configurado solo el sitio', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    expect(esNuestro(new URL('https://abc.supabase.co/storage/v1/object/public/logos/x.webp'))).toBe(false);
  });
});
