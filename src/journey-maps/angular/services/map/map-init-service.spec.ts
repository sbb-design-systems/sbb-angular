import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { StyleSpecification } from 'maplibre-gl';

import { SbbMapInitService } from './map-init-service';

describe('SbbMapInitService#fetchStyle', () => {
  let service: SbbMapInitService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(SbbMapInitService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the supported POI source even when obsolete options are set', () => {
    let style: StyleSpecification | undefined;
    service
      .fetchStyle('/style.json', { categories: [], environment: 'int', includePreview: true })
      .subscribe((result) => (style = result));

    http.expectOne('/style.json').flush({
      version: 8,
      sources: {
        'journey-pois-source': {
          type: 'vector',
          url: 'https://tiles.example/data/journey_pois.json?key=1',
        },
      },
      layers: [],
    });

    expect(style?.sources['journey-pois-source']).toEqual(
      jasmine.objectContaining({ url: 'https://tiles.example/data/journey_pois.json?key=1' }),
    );
  });

  it('leaves custom POI source URLs unchanged', () => {
    let style: StyleSpecification | undefined;
    service.fetchStyle('/style.json').subscribe((result) => (style = result));

    http.expectOne('/style.json').flush({
      version: 8,
      sources: {
        'journey-pois-source': {
          type: 'vector',
          url: '/custom_preview/other_integration.json?key=1',
        },
      },
      layers: [],
    });

    expect(style?.sources['journey-pois-source']).toEqual(
      jasmine.objectContaining({ url: '/custom_preview/other_integration.json?key=1' }),
    );
  });

  it('normalizes known obsolete filenames only in the managed source', () => {
    const cases = [
      {
        input: 'https://int.example/data/journey_pois_integration.json?key=1',
        expected: 'https://int.example/data/journey_pois.json?key=1',
      },
      {
        input: '/data/journey_pois_preview.json?redirect=/journey_pois_preview.json#section',
        expected: '/data/journey_pois.json?redirect=/journey_pois_preview.json#section',
      },
      {
        input: 'data/journey_pois_integration_preview.json',
        expected: 'data/journey_pois.json',
      },
    ];

    cases.forEach(({ input, expected }) => {
      let style: StyleSpecification | undefined;
      service
        .fetchStyle('/style.json', { categories: [], environment: 'int', includePreview: true })
        .subscribe((result) => (style = result));

      http.expectOne('/style.json').flush({
        version: 8,
        sources: {
          'journey-pois-source': { type: 'vector', url: input },
          other: { type: 'vector', url: '/data/journey_pois_preview.json' },
        },
        layers: [],
      });

      expect(style?.sources['journey-pois-source']).toEqual(
        jasmine.objectContaining({ url: expected }),
      );
      expect(style?.sources['other']).toEqual(
        jasmine.objectContaining({ url: '/data/journey_pois_preview.json' }),
      );
    });
  });

  it('leaves custom source URLs without a JSON filename unchanged', () => {
    let style: StyleSpecification | undefined;
    service.fetchStyle('/style.json').subscribe((result) => (style = result));

    http.expectOne('/style.json').flush({
      version: 8,
      sources: {
        'journey-pois-source': { type: 'vector', url: 'https://tiles.example/custom?key=1' },
      },
      layers: [],
    });

    expect(style?.sources['journey-pois-source']).toEqual(
      jasmine.objectContaining({ url: 'https://tiles.example/custom?key=1' }),
    );
  });
});
