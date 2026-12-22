import { SbbMapPoiService } from '../../../services/map/map-poi-service';

import { SbbMapLayerFilter } from './map-layer-filter';

describe('MapLayerFilterService#pinLayers', () => {
  const pinLayerIds = ['journey-pois-first', 'journey-pois-first-hover'];
  const levelFilter = (level: number) => [
    '==',
    ['case', ['has', 'level'], ['get', 'level'], 0],
    level,
  ];
  let service: SbbMapLayerFilter;
  let filters: Map<string, any>;
  let visibility: Map<string, string>;

  beforeEach(() => {
    service = new SbbMapLayerFilter();
  });

  // Filters as delivered by the current sbbmaps_bright style.
  function setupMap(initialFilters: Record<string, any>, layerIds = pinLayerIds): any {
    filters = new Map(Object.entries(initialFilters));
    visibility = new Map();
    const map = {
      getStyle: () => ({
        layers: layerIds.map((id) => ({ id, type: 'symbol' })),
        sources: {},
      }),
      getFilter: (layerId: string) => filters.get(layerId),
      setFilter: (layerId: string, filter: any) => {
        if (!layerIds.includes(layerId)) {
          throw new Error('setFilter: LayerId not found in map mock:' + layerId);
        }
        filters.set(layerId, filter);
      },
      setLayoutProperty: (layerId: string, _: string, value: string) =>
        visibility.set(layerId, value),
      getLayer: () => undefined,
    } as any;
    service.setMap(map);
    return map;
  }

  it('should replace the legacy style category filter by the level condition', () => {
    setupMap({
      'journey-pois-first': ['in', 'subCategory', 'park_rail'],
      'journey-pois-first-hover': undefined,
    });
    service.setPinLevelFilter(0);
    expect(filters.get('journey-pois-first')).toEqual(levelFilter(0));
    expect(filters.get('journey-pois-first-hover')).toEqual(levelFilter(0));
  });

  it('should not recognize a non-numeric level value as the SDK level condition', () => {
    const foreign = ['==', ['case', ['has', 'level'], ['get', 'level'], 0], 'x'];
    setupMap({ 'journey-pois-first': foreign, 'journey-pois-first-hover': undefined });
    service.setPinLevelFilter(1);
    expect(filters.get('journey-pois-first')).toEqual(['all', foreign, levelFilter(1)]);
  });

  it('should replace only the level condition and keep category and host conditions', () => {
    const category = ['in', ['get', 'subCategory'], ['literal', ['atm']]];
    const host = ['>', ['get', 'floor'], 2];
    setupMap({
      'journey-pois-first': ['all', host, category, levelFilter(0)],
      'journey-pois-first-hover': category,
    });
    service.setPinLevelFilter(-1);
    service.setPinLevelFilter(2);
    expect(filters.get('journey-pois-first')).toEqual(['all', host, category, levelFilter(2)]);
    expect(filters.get('journey-pois-first-hover')).toEqual(['all', category, levelFilter(2)]);
  });

  it('should treat nested any and negation groups as opaque', () => {
    const anyFilter = ['any', levelFilter(5), ['==', ['get', 'floor'], 1]];
    const notFilter = ['!', levelFilter(7)];
    setupMap({
      'journey-pois-first': ['all', anyFilter, notFilter],
      'journey-pois-first-hover': anyFilter,
    });
    service.setPinLevelFilter(1);
    service.setPinLevelFilter(3);
    expect(filters.get('journey-pois-first')).toEqual([
      'all',
      anyFilter,
      notFilter,
      levelFilter(3),
    ]);
    expect(filters.get('journey-pois-first-hover')).toEqual(['all', anyFilter, levelFilter(3)]);
  });

  it('should remove only the level and legacy conditions for an undefined level and add it again later', () => {
    const category = ['in', ['get', 'subCategory'], ['literal', ['atm']]];
    const host = ['>', ['get', 'floor'], 2];
    setupMap({
      'journey-pois-first': ['all', host, category, levelFilter(1)],
      'journey-pois-first-hover': ['all', ['in', 'subCategory', 'park_rail'], levelFilter(1)],
    });
    service.setPinLevelFilter(undefined);
    expect(filters.get('journey-pois-first')).toEqual(['all', host, category]);
    expect(filters.get('journey-pois-first-hover')).toBeNull();

    service.setPinLevelFilter(3);
    expect(filters.get('journey-pois-first')).toEqual(['all', host, category, levelFilter(3)]);
    expect(filters.get('journey-pois-first-hover')).toEqual(levelFilter(3));
  });

  it('should not change the pin layers when setting the level filter of the level layers', () => {
    setupMap({
      'journey-pois-first': ['in', 'subCategory', 'park_rail'],
      'journey-pois-first-hover': undefined,
    });
    service.setLevelFilter(1);
    expect(filters.get('journey-pois-first')).toEqual(['in', 'subCategory', 'park_rail']);
    expect(filters.get('journey-pois-first-hover')).toBeUndefined();
  });

  it('should skip pin layers that are not part of the style', () => {
    setupMap({}, ['journey-pois-first']);
    service.setPinLevelFilter(1);
    expect(filters.get('journey-pois-first')).toEqual(levelFilter(1));
    expect(filters.has('journey-pois-first-hover')).toBeFalse();
  });

  it('should keep the level and category conditions across alternating updates', () => {
    const poiLayerIds = [
      ...pinLayerIds,
      'journey-pois-second-2d',
      'journey-pois-second-hover-2d',
      'journey-pois-second-lvl',
      'journey-pois-second-hover-lvl',
      'journey-pois-third-2d',
      'journey-pois-third-lvl',
    ];
    const map = setupMap(
      {
        'journey-pois-first': ['in', 'subCategory', 'park_rail'],
        'journey-pois-first-hover': undefined,
      },
      poiLayerIds,
    );
    const poiService = new SbbMapPoiService();
    const categoryFilter = (...categories: string[]) => [
      'in',
      ['get', 'subCategory'],
      ['literal', categories],
    ];

    service.setPinLevelFilter(1);
    poiService.updatePoiVisibility(map, true, { categories: ['atm'] });
    pinLayerIds.forEach((layerId) =>
      expect(filters.get(layerId)).toEqual(['all', levelFilter(1), categoryFilter('atm')]),
    );

    service.setPinLevelFilter(-1);
    poiService.updatePoiVisibility(map, true, { categories: ['bakery'] });
    service.setPinLevelFilter(0);
    pinLayerIds.forEach((layerId) =>
      expect(filters.get(layerId)).toEqual(['all', categoryFilter('bakery'), levelFilter(0)]),
    );

    poiService.updatePoiVisibility(map, true, { categories: [] });
    pinLayerIds.forEach((layerId) => {
      expect(filters.get(layerId)).toEqual(levelFilter(0));
      expect(visibility.get(layerId)).toBe('none');
    });
    service.setPinLevelFilter(2);
    pinLayerIds.forEach((layerId) => expect(filters.get(layerId)).toEqual(levelFilter(2)));
  });
});

describe('MapLayerFilterService', () => {
  let service: SbbMapLayerFilter;
  let mapMock: any;
  let rokasBackgroundLayerMock: any;
  let calculatedFilter: any[];
  const testLayerId = 'station-platform-lvl';

  beforeEach(() => {
    service = new SbbMapLayerFilter();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should not change filter if nothing to do', () => {
    const oldFilter = [
      'all',
      ['==', ['geometry-type'], 'Point'],
      ['==', 'lorem-ipsum', '1234567890'],
    ];
    configureMapMock(oldFilter);
    const level = 1;
    service.setLevelFilter(level);
    expect(calculatedFilter).toEqual(oldFilter);
  });

  it('should set new floor - simple', () => {
    const oldFilter = ['==', 'floor', '0'];
    configureMapMock(oldFilter);
    const level = 1;
    service.setLevelFilter(level);
    expect(calculatedFilter).toEqual(['==', 'floor', 1]);
  });

  it('should set new floor - advanced', () => {
    const oldFilter = ['==', ['get', 'floor'], '0'];
    configureMapMock(oldFilter);
    const level = -1;
    service.setLevelFilter(level);
    expect(calculatedFilter).toEqual(['==', ['get', 'floor'], -1]);
  });

  it('should set new floor - expert', () => {
    const oldFilter = ['all', ['==', ['geometry-type'], 'Polygon'], ['==', 'floor', '0.0']];
    configureMapMock(oldFilter);
    const level = 2.0;
    service.setLevelFilter(level);
    expect(calculatedFilter).toEqual([
      'all',
      ['==', ['geometry-type'], 'Polygon'],
      ['==', 'floor', 2],
    ]);
  });

  it('should set new level - case-filter', () => {
    const oldFilter = [
      'all',
      ['==', ['case', ['has', 'level'], ['get', 'level'], 0], 0],
      ['==', ['geometry-type'], 'Polygon'],
    ];
    configureMapMock(oldFilter);
    const level = 2;
    service.setLevelFilter(level);
    expect(calculatedFilter).toEqual([
      'all',
      ['==', ['case', ['has', 'level'], ['get', 'level'], 0], 2],
      ['==', ['geometry-type'], 'Polygon'],
    ]);
  });

  it('should set new level - shortbread get-level filter', () => {
    const oldFilter = [
      'all',
      ['==', ['get', 'level'], 0],
      ['match', ['get', 'kind'], ['corridor', 'area'], true, false],
    ];
    configureMapMock(oldFilter);
    const level = -1;
    service.setLevelFilter(level);
    expect(calculatedFilter).toEqual([
      'all',
      ['==', ['get', 'level'], -1],
      ['match', ['get', 'kind'], ['corridor', 'area'], true, false],
    ]);
  });

  it('should set rokas_background_mask layer to visible when level < 0', () => {
    configureMapMock([]);
    const level = -4;
    expect(rokasBackgroundLayerMock.visibility).toEqual('none');
    service.setLevelFilter(level);
    expect(rokasBackgroundLayerMock.visibility).toEqual('visible');
  });

  it('should keep rokas_background_mask hidden when level >= 0', () => {
    configureMapMock([]);
    const level = 2;
    expect(rokasBackgroundLayerMock.visibility).toEqual('none');
    service.setLevelFilter(level);
    expect(rokasBackgroundLayerMock.visibility).toEqual('none');
  });

  function configureMapMock(filter: any[]): void {
    mapMock = {
      getStyle: () => {
        return {
          layers: createMapLayersMock(),
        };
      },
      setFilter: (layerId: string, newFilter: any[]) => {
        if (layerId === testLayerId) {
          calculatedFilter = newFilter;
        } else {
          throw new Error('setFilter: LayerId not found in map mock:' + layerId);
        }
      },
      getFilter: () => {
        return filter;
      },
    };

    service.setMap(mapMock);
  }

  function createMapLayersMock(): any[] {
    const mapLayerMock = {
      id: testLayerId,
      visibility: 'visible',
      type: 'fill',
    };

    rokasBackgroundLayerMock = {
      id: 'rokas_background_mask',
      visibility: 'none',
      type: 'background',
    };

    mapMock.getLayer = (layerId: string) => {
      if (layerId === 'rokas_background_mask') {
        return rokasBackgroundLayerMock;
      } else if (layerId === testLayerId) {
        return mapLayerMock;
      } else {
        throw new Error('getLayer: LayerId not found in map mock:' + layerId);
      }
    };

    return [mapLayerMock, rokasBackgroundLayerMock];
  }
});
