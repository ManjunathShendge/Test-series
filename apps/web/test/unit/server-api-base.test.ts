import { afterEach, describe, expect, it, vi } from 'vitest';
import { serverApiBase } from '@/lib/api/server-headers';

describe('serverApiBase', () => {
  afterEach(() => vi.unstubAllEnvs());
  const env = (values: Record<string, string>) => {
    for (const key of ['API_SERVICE_URL', 'API_BASE_URL', 'NEXT_PUBLIC_API_BASE_URL']) vi.stubEnv(key, values[key] ?? '');
  };

  it('uses the Vercel service binding first, with or without a trailing slash', () => {
    env({ API_SERVICE_URL: 'https://api.internal.example', API_BASE_URL: 'http://ignored/v1' });
    expect(serverApiBase()).toBe('https://api.internal.example/v1');
    env({ API_SERVICE_URL: 'https://api.internal.example/' });
    expect(serverApiBase()).toBe('https://api.internal.example/v1');
  });

  it('reads the binding on every call, so a value injected after load is used', () => {
    env({});
    expect(serverApiBase()).toBe('http://localhost:3001/v1');
    vi.stubEnv('API_SERVICE_URL', 'https://late.example');
    expect(serverApiBase()).toBe('https://late.example/v1');
  });

  it('falls back to API_BASE_URL, then an absolute public base, never a relative one', () => {
    env({ API_BASE_URL: 'https://api.example.com/v1/' });
    expect(serverApiBase()).toBe('https://api.example.com/v1');
    env({ NEXT_PUBLIC_API_BASE_URL: 'https://site.example.com/api/v1' });
    expect(serverApiBase()).toBe('https://site.example.com/api/v1');
    env({ NEXT_PUBLIC_API_BASE_URL: '/api/v1' });
    expect(serverApiBase()).toBe('http://localhost:3001/v1');
  });
});
