import { describe, expect, it, vi, afterEach } from 'vitest';
import { getApiBaseUrl, apiUrl, fetchWithOriginFallback, PUBLIC_SERVER_URL } from './apiUrl';
import { api } from '../services/api';

describe('apiUrl & safe JSON response handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (typeof window !== 'undefined') {
      localStorage.removeItem('mb_custom_server_url');
    }
  });

  it.each([
    'https://masti-base2.lovable.app',
    'https://masti-base.lovable.app',
    'https://masti-basen.lovable.app',
  ])('migrates the saved legacy host %s to mastibase4 without clearing it', (legacyUrl) => {
    localStorage.setItem('mb_custom_server_url', legacyUrl);
    expect(getApiBaseUrl()).toBe(PUBLIC_SERVER_URL);
    expect(localStorage.getItem('mb_custom_server_url')).toBe(PUBLIC_SERVER_URL);
    expect(apiUrl('/api/v1/media?limit=100')).toBe(`${PUBLIC_SERVER_URL}/api/v1/media?limit=100`);
  });

  it('keeps an unrelated custom server URL unchanged', () => {
    expect(PUBLIC_SERVER_URL).toBe('https://mastibase4.lovable.app');
    localStorage.setItem('mb_custom_server_url', 'https://my-custom-server.example');
    expect(getApiBaseUrl()).toBe('https://my-custom-server.example');
    expect(localStorage.getItem('mb_custom_server_url')).toBe('https://my-custom-server.example');
  });

  it('falls back to same-origin path and clears unreachable custom server URL on network failure', async () => {
    localStorage.setItem('mb_custom_server_url', 'https://unreachable.example.com');
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, user: { id: 'usr_1' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchWithOriginFallback('/api/auth/me');
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://unreachable.example.com/api/auth/me', undefined);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/me', undefined);
    expect(localStorage.getItem('mb_custom_server_url')).toBeNull();
  });

  it('returns safe structured error instead of throwing SyntaxError when /api/v1/media returns HTML', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!doctype html><html><body>Project not found</body></html>', {
          status: 404,
          headers: { 'content-type': 'text/html; charset=UTF-8' },
        })
      )
    );

    const res = await api.getMedia({ limit: 100, sort: 'newest' });
    expect(res.success).toBe(false);
    expect(String(res.error || '')).toContain('Server error (404)');
  });
});
