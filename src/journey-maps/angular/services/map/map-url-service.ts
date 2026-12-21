import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class SbbMapUrlService {
  normalizePoiSourceUrl(url: string): string {
    const queryStart = url.search(/[?#]/);
    const path = queryStart === -1 ? url : url.slice(0, queryStart);
    const query = queryStart === -1 ? '' : url.slice(queryStart);
    return (
      path.replace(
        /(^|\/)journey_pois(?:_integration(?:_preview)?|_preview)\.json$/,
        '$1journey_pois.json',
      ) + query
    );
  }
}
