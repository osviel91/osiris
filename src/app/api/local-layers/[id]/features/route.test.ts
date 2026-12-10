import { beforeEach, describe, expect, it, vi } from 'vitest';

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

function featureRequest() {
  return GET(
    new Request('http://admin.test/api/local-layers/layer-1/features?limit=500'),
    { params: Promise.resolve({ id: 'layer-1' }) },
  );
}

describe('GET /api/local-layers/[id]/features', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isLocalGeoApiConfiguredMock.mockReturnValue(true);
    isLocalLayerIdMock.mockImplementation((id: string) => id === 'layer-1');
  });

  it('returns 504 with a stable message when the Geo API request times out', async () => {
    getLocalLayerFeaturesMock.mockRejectedValue(
      new DOMException('The operation timed out', 'TimeoutError'),
    );

    const response = await featureRequest();

    expect(response.status).toBe(504);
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
