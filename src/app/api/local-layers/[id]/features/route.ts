import { NextResponse } from 'next/server';

import { getLocalLayerFeatures, isLocalGeoApiConfigured, isLocalLayerId, type LocalFeaturePage } from '@/lib/local-geo-api';

export function toLocalFeaturePageResponse(page: LocalFeaturePage) {
  return { ...page.geojson, next_cursor: page.nextCursor };
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'TimeoutError';
}

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const routeStart = performance.now();
  const { id } = await params;
  const search = new URL(request.url).searchParams;
  const timings = search.has('bbox') ? { upstream_ms: 0, normalization_ms: 0 } : undefined;
  const validId = isLocalLayerId(id);

  function respond(body: unknown, status: number, featureCount?: number) {
    const buildStart = timings ? performance.now() : 0;
    const response = NextResponse.json(body, { status });
    if (timings) {
      const built = performance.now(); // Route time ends before downstream delivery.
      console.info(JSON.stringify({
        event: 'local_layer_bbox_timing',
        layer_id: validId ? id : null,
        status,
        upstream_ms: timings.upstream_ms,
        normalization_ms: timings.normalization_ms,
        response_build_ms: built - buildStart,
        route_ms: built - routeStart,
        feature_count: featureCount,
      }));
    }
    return response;
  }

  if (!isLocalGeoApiConfigured()) {
    return respond({ error: 'Local data unavailable' }, 503);
  }
  if (!validId) {
    return respond({ error: 'Invalid local layer' }, 400);
  }
  try {
    const page = await getLocalLayerFeatures(id, search, timings);
    return respond(toLocalFeaturePageResponse(page), 200, page.geojson.features.length);
  } catch (error) {
    if (isTimeoutError(error)) {
      return respond({ error: 'Local data request timed out' }, 504);
    }
    return respond({ error: 'Local data unavailable' }, 502);
  }
}
