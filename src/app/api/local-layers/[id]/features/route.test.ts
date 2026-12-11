import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getLocalLayerFeaturesMock, isLocalGeoApiConfiguredMock, isLocalLayerIdMock } = vi.hoisted(() => ({
  getLocalLayerFeaturesMock: vi.fn(),
  isLocalGeoApiConfiguredMock: vi.fn(),
  isLocalLayerIdMock: vi.fn(),
}));

vi.mock('@/lib/local-geo-api', () => ({
  getLocalLayerFeatures: getLocalLayerFeaturesMock,
  isLocalGeoApiConfigured: isLocalGeoApiConfiguredMock,
  isLocalLayerId: isLocalLayerIdMock,
}));

import { GET, toLocalFeaturePageResponse } from './route';

function featureRequest(query = 'limit=500') {
  return GET(
    new Request(`http://admin.test/api/local-layers/layer-1/features?${query}`),
    { params: Promise.resolve({ id: 'layer-1' }) },
  );
}

describe('GET /api/local-layers/[id]/features', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    isLocalGeoApiConfiguredMock.mockReturnValue(true);
    isLocalLayerIdMock.mockImplementation((id: string) => id === 'layer-1');
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('does not log successful requests without bbox', async () => {
    getLocalLayerFeaturesMock.mockResolvedValue({ geojson: { type: 'FeatureCollection', features: [] }, nextCursor: null });
    const response = await featureRequest();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ type: 'FeatureCollection', features: [], next_cursor: null });
    expect(console.info).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'Invalid local layer'],
    [503, 'Local data unavailable'],
    [502, 'Local data unavailable'],
    [504, 'Local data request timed out'],
  ] as const)('logs only safe fields once for bbox status %i', async (status, error) => {
    isLocalGeoApiConfiguredMock.mockReturnValue(status !== 503);
    isLocalLayerIdMock.mockReturnValue(status !== 400);
    getLocalLayerFeaturesMock.mockRejectedValue(status === 504
      ? new DOMException('private timeout', 'TimeoutError') : new Error('private upstream error'));
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => ++now);
    const response = await featureRequest('bbox=&cursor=secret&token=private');

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    const calls = vi.mocked(console.info).mock.calls;
    expect(calls).toEqual([[expect.any(String)]]);
    expect(JSON.parse(calls[0][0])).toEqual({
      event: 'local_layer_bbox_timing', layer_id: status === 400 ? null : 'layer-1', status,
      upstream_ms: 0, normalization_ms: 0, response_build_ms: 1, route_ms: 2,
    });
  });

  it('returns 504 with a stable message when the Geo API request times out', async () => {
    getLocalLayerFeaturesMock.mockRejectedValue(
      new DOMException('The operation timed out', 'TimeoutError'),
    );

    const response = await featureRequest();

    expect(response.status).toBe(504);
    expect(console.info).not.toHaveBeenCalled();
    expect(await response.json()).toEqual({ error: 'Local data request timed out' });
  });

  it('keeps generic upstream errors as 502', async () => {
    getLocalLayerFeaturesMock.mockRejectedValue(new Error('upstream failed'));

    const response = await featureRequest();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'Local data unavailable' });
  });

  it('returns 503 when the local Geo API is not configured', async () => {
    isLocalGeoApiConfiguredMock.mockReturnValue(false);

    const response = await featureRequest();

    expect(response.status).toBe(503);
    expect(getLocalLayerFeaturesMock).not.toHaveBeenCalled();
  });

  it('returns 400 for an invalid layer id', async () => {
    isLocalLayerIdMock.mockReturnValue(false);

    const response = await featureRequest();

    expect(response.status).toBe(400);
    expect(getLocalLayerFeaturesMock).not.toHaveBeenCalled();
  });
});

describe('toLocalFeaturePageResponse', () => {
  it('returns the browser GeoJSON page contract', () => {
    const page = {
      geojson: { type: 'FeatureCollection' as const, features: [] },
      nextCursor: 'next-page',
    };

    expect(toLocalFeaturePageResponse(page)).toEqual({
      type: 'FeatureCollection',
      features: [],
      next_cursor: 'next-page',
    });
  });
});
