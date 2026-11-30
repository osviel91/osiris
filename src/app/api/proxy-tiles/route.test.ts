import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

const styleUrl = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

function request(url: string) {
  return new NextRequest(`http://localhost:3000/api/proxy-tiles?url=${encodeURIComponent(url)}`);
}

afterEach(() => vi.unstubAllGlobals());

describe('GET /api/proxy-tiles', () => {
  it('fetches a CARTO style without the User-Agent that the CDN rejects', async () => {
    const upstream = vi.fn().mockResolvedValue(new Response('{"version":8}', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));
    vi.stubGlobal('fetch', upstream);

    const response = await GET(request(styleUrl));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(await response.text()).toBe('{"version":8}');
    expect(upstream).toHaveBeenCalledOnce();
    expect(upstream.mock.calls[0][0]).toBe(styleUrl);
    expect(upstream.mock.calls[0][1].headers).not.toHaveProperty('User-Agent');
  });

  it('keeps blocking domains outside CARTO', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    const response = await GET(request('https://example.com/style.json'));
    expect(response.status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('propagates an upstream denial instead of returning an image', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })));
    const response = await GET(request(styleUrl));
    expect(response.status).toBe(403);
  });
});
