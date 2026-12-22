import { HttpClientModule } from '@angular/common/http';
import { provideCheckNoChangesConfig } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Map as MaplibreMap, Style } from 'maplibre-gl';
import { asyncScheduler, BehaviorSubject, Observable, of, scheduled } from 'rxjs';

import { SbbLevelSwitcher } from './components/level-switch/services/level-switcher';
import { SbbMapLayerFilter } from './components/level-switch/services/map-layer-filter';
import { SbbJourneyMaps } from './journey-maps';
import { SbbJourneyMapsModule } from './journey-maps.module';
import { SbbMarker } from './model/marker';
import { SbbMapInitService } from './services/map/map-init-service';
import { SbbMapMarkerService } from './services/map/map-marker-service';

let component: SbbJourneyMaps;
let fixture: ComponentFixture<SbbJourneyMaps>;
let validatingStyle: Style | undefined;

describe('JourneyMapsClientComponent#selectedMarkerId', () => {
  beforeEach(() => {
    configureTestingModule();
  });

  beforeEach(() => {
    setupFixtureAndComponent();
  });

  function setSelectedMarkerId(markerId: string | undefined): void {
    component.selectedMarkerId = markerId;
    fixture.detectChanges();
  }

  it('should emit when (un-)selecting a marker', (doneFn) => {
    setSelectedMarkerId('work');
    component.selectedMarkerIdChange.subscribe((id: string | undefined) => {
      expect(id).toBeFalsy();
      doneFn();
    });
    setSelectedMarkerId(undefined);
  });

  it('should emit when selecting a marker', (doneFn) => {
    component.selectedMarkerIdChange.subscribe((id: string) => {
      expect(id).toBe('work');
      doneFn();
    });
    setSelectedMarkerId('work');
  });
});

describe('JourneyMapsClientComponent#poiPinFilters', () => {
  afterEach(() => {
    validatingStyle?._remove();
    validatingStyle = undefined;
  });

  it('should replace the legacy pin category and set the modern one on hover', async () => {
    const { style, errors } = await setupValidatingStyle();
    const map = setupPoiMap(style);
    const layers = ['journey-pois-first', 'journey-pois-first-hover'];
    expect(JSON.stringify(map.getFilter(layers[0]))).toBe(
      JSON.stringify(['in', 'subCategory', 'park_rail']),
    );
    expect(map.getFilter(layers[1])).toBeUndefined();
    setPoiOptions({ categories: ['atm'] });
    const categoryFilter = ['in', ['get', 'subCategory'], ['literal', ['atm']]];
    layers.forEach((layer) =>
      expect(JSON.stringify(map.getFilter(layer))).toBe(JSON.stringify(categoryFilter)),
    );
    expect(errors).toEqual([]);
  });

  it('should replace a legacy category in a top-level all and keep the host', () => {
    const map = setupPoiMap();
    const hostCondition = ['==', ['get', 'floor'], 2];
    map.setFilter('journey-pois-first', [
      'all',
      ['in', 'subCategory', 'park_rail'],
      hostCondition,
    ] as any);

    setPoiOptions({ categories: ['atm'] });

    expect(JSON.stringify(map.getFilter('journey-pois-first'))).toBe(
      JSON.stringify(['all', hostCondition, ['in', ['get', 'subCategory'], ['literal', ['atm']]]]),
    );
  });

  it('should collapse an all of only categories to the new one or to null', () => {
    const map = setupPoiMap();
    const oldCategory = ['in', ['get', 'subCategory'], ['literal', ['bakery']]];
    map.setFilter('journey-pois-first', [
      'all',
      ['in', 'subCategory', 'park_rail'],
      oldCategory,
    ] as any);

    setPoiOptions({ categories: ['atm'] });
    expect(JSON.stringify(map.getFilter('journey-pois-first'))).toBe(
      JSON.stringify(['in', ['get', 'subCategory'], ['literal', ['atm']]]),
    );

    map.setFilter('journey-pois-first', ['all', oldCategory] as any);
    setPoiOptions({ categories: [] });
    expect(map.getFilter('journey-pois-first') ?? null).toBeNull();
  });

  it('should keep a legacy-syntax host filter as the combined one is invalid', async () => {
    const { style, errors } = await setupValidatingStyle();
    const map = setupPoiMap(style);
    const legacyHostFilter = ['==', 'floor', 1];
    map.setFilter('journey-pois-first', legacyHostFilter as any);
    expect(errors).toEqual([]);

    setPoiOptions({ categories: ['atm'] });

    expect(JSON.stringify(map.getFilter('journey-pois-first'))).toBe(
      JSON.stringify(legacyHostFilter),
    );
    expect(errors.length).toBeGreaterThan(0);
  });

  it('should preserve modern host expressions and replace only generated categories', async () => {
    const { style, errors } = await setupValidatingStyle();
    const map = setupPoiMap(style);
    const layers = ['journey-pois-first', 'journey-pois-first-hover'];
    const independentMatch = [
      'match',
      ['get', 'subCategory'],
      ['park_rail'],
      ['==', ['get', 'floor'], 2],
      true,
    ];
    const unrecognizedCategories = [
      ['match', ['get', 'subCategory'], ['park_rail'], true, false],
      ['==', ['get', 'subCategory'], 'park_rail'],
    ];
    const anyFilter = ['any', ['==', ['get', 'floor'], 0], ['==', ['get', 'floor'], 1]];
    const notFilter = ['!', ['==', ['get', 'floor'], 3]];
    const groupedHostFilter = ['all', anyFilter, notFilter, independentMatch];
    map.setFilter(layers[0], ['all', ...unrecognizedCategories] as any);
    map.setFilter(layers[1], groupedHostFilter as any);

    for (const category of ['atm', 'bakery', 'bakery']) {
      setPoiOptions({ categories: [category] });
      const categoryFilter = ['in', ['get', 'subCategory'], ['literal', [category]]];
      expect(JSON.stringify(map.getFilter(layers[0]))).toBe(
        JSON.stringify(['all', ...unrecognizedCategories, categoryFilter]),
      );
      expect(JSON.stringify(map.getFilter(layers[1]))).toBe(
        JSON.stringify(['all', anyFilter, notFilter, independentMatch, categoryFilter]),
      );
    }
    expect(errors).toEqual([]);
  });

  it('should keep host filters during empty, missing and re-selected categories', () => {
    const map = setupPoiMap();
    const hostFilter = ['>', ['get', 'floor'], 2];
    const nestedHostFilter = [
      'all',
      ['any', ['==', ['get', 'floor'], 1], ['==', ['get', 'floor'], 2]],
      ['!', ['==', ['get', 'floor'], 3]],
    ];
    map.setFilter('journey-pois-first', hostFilter as any);
    map.setFilter('journey-pois-first-hover', nestedHostFilter as any);

    setPoiOptions({ categories: ['atm'] });
    setPoiOptions({ categories: [] });
    expect(JSON.stringify(map.getFilter('journey-pois-first'))).toBe(JSON.stringify(hostFilter));
    expect(JSON.stringify(map.getFilter('journey-pois-first-hover'))).toBe(
      JSON.stringify(nestedHostFilter),
    );
    expect(map.getVisibility('journey-pois-first')).toBe('none');
    expect(map.getVisibility('journey-pois-first-hover')).toBe('none');

    setPoiOptions({} as any);
    expect(JSON.stringify(map.getFilter('journey-pois-first'))).toBe(JSON.stringify(hostFilter));
    expect(JSON.stringify(map.getFilter('journey-pois-first-hover'))).toBe(
      JSON.stringify(nestedHostFilter),
    );
    expect(map.getVisibility('journey-pois-first')).toBe('none');
    expect(map.getVisibility('journey-pois-first-hover')).toBe('none');

    setPoiOptions({ categories: ['bakery'] });
    const categoryFilter = ['in', ['get', 'subCategory'], ['literal', ['bakery']]];
    expect(JSON.stringify(map.getFilter('journey-pois-first'))).toBe(
      JSON.stringify(['all', hostFilter, categoryFilter]),
    );
    expect(JSON.stringify(map.getFilter('journey-pois-first-hover'))).toBe(
      JSON.stringify(['all', nestedHostFilter[1], nestedHostFilter[2], categoryFilter]),
    );
    expect(map.getVisibility('journey-pois-first')).toBe('visible');
    expect(map.getVisibility('journey-pois-first-hover')).toBe('visible');
  });

  it('should preserve the level condition on both pin layers across category updates', () => {
    const map = setupPoiMap();
    const layers = ['journey-pois-first', 'journey-pois-first-hover'];
    const levelFilter = ['==', ['case', ['has', 'level'], ['get', 'level'], 0], 2];
    layers.forEach((layer) => map.setFilter(layer, levelFilter as any));

    setPoiOptions({ categories: ['atm'] });
    layers.forEach((layer) =>
      expect(JSON.stringify(map.getFilter(layer))).toBe(
        JSON.stringify(['all', levelFilter, ['in', ['get', 'subCategory'], ['literal', ['atm']]]]),
      ),
    );

    setPoiOptions({ categories: [] });
    layers.forEach((layer) => {
      expect(JSON.stringify(map.getFilter(layer))).toBe(JSON.stringify(levelFilter));
      expect(map.getVisibility(layer)).toBe('none');
    });

    setPoiOptions({ categories: ['bakery'] });
    layers.forEach((layer) =>
      expect(JSON.stringify(map.getFilter(layer))).toBe(
        JSON.stringify([
          'all',
          levelFilter,
          ['in', ['get', 'subCategory'], ['literal', ['bakery']]],
        ]),
      ),
    );
  });

  it('should apply the level condition on both pin layers of a validating style', async () => {
    const { style, errors } = await setupValidatingStyle();
    const levelFilter = ['==', ['case', ['has', 'level'], ['get', 'level'], 0], 1];
    const layerFilter = new SbbMapLayerFilter();
    layerFilter.setMap({
      getStyle: () => ({ layers: style.serialize()?.layers }),
      getFilter: (layerId: string) => style.getFilter(layerId),
      setFilter: (layerId: string, filter: any) => style.setFilter(layerId, filter),
      getLayer: () => undefined,
    } as unknown as MaplibreMap);

    layerFilter.setPinLevelFilter(1);

    ['journey-pois-first', 'journey-pois-first-hover'].forEach((layer) =>
      expect(JSON.stringify(style.getFilter(layer))).toBe(JSON.stringify(levelFilter)),
    );
    expect(errors).toEqual([]);
  });

  it('should apply the pin level condition only in 3D mode', fakeAsync(() => {
    const layers = ['journey-pois-first', 'journey-pois-first-hover'];
    const levelFilter = ['==', ['case', ['has', 'level'], ['get', 'level'], 0], 2];
    const expectFilters = (expected: unknown) =>
      layers.forEach((layer) =>
        expect(JSON.stringify(map.getFilter(layer))).toBe(JSON.stringify(expected)),
      );
    const map = setupPoiMap(undefined, 2);
    tick(500); // _executeWhenMapStyleLoaded delays its callback by 500 ms
    const setLevelSwitch = (levelSwitch: boolean) => {
      fixture.componentRef.setInput('uiOptions', { levelSwitch });
      fixture.detectChanges();
    };

    // 3D: level selected and levelSwitch enabled (default).
    expectFilters(levelFilter);

    setSelectedLevel(undefined);
    expectFilters(null);

    setSelectedLevel(2);
    expectFilters(levelFilter);

    setLevelSwitch(false);
    expectFilters(null);

    setLevelSwitch(true);
    expectFilters(levelFilter);
  }));

  it('should keep Webshop filters on both pin layers after a delayed update', async () => {
    const { style, errors } = await setupValidatingStyle();
    const map = setupPoiMap(style);
    const layers = ['journey-pois-first', 'journey-pois-first-hover'];
    const categories = ['supermarket', 'clothes', 'cafe'];
    const categoryFilter = ['in', ['get', 'subCategory'], ['literal', categories]];
    const levelFilter = ['==', ['case', ['has', 'level'], ['get', 'level'], 0], 1];
    const webshopFilter = ['all', categoryFilter, levelFilter];
    const initialOptions = { categories, environment: 'prod' };

    let mapReadyCount = 0;
    component.mapReady.subscribe((readyMap) => {
      mapReadyCount++;
      setPoiOptions(initialOptions);
      layers.forEach((layer) => readyMap.setFilter(layer, webshopFilter as any));

      setPoiOptions({ ...initialOptions, categories: [...categories], environment: 'int' });
      layers.forEach((layer) =>
        expect(JSON.stringify(map.getFilter(layer))).toBe(JSON.stringify(webshopFilter)),
      );
    });

    map.triggerOnceStyleData();

    expect(mapReadyCount).toBe(1);
    const updatedFilter = ['all', levelFilter, categoryFilter];
    layers.forEach((layer) =>
      expect(JSON.stringify(map.getFilter(layer))).toBe(JSON.stringify(updatedFilter)),
    );
    expect(errors).toEqual([]);
  });
});

if (window.TouchEvent) {
  describe('JourneyMapsClientComponent#touchEventCollector', () => {
    beforeEach(() => {
      configureTestingModule();
    });

    beforeEach(() => {
      setupFixtureAndComponent(false);
    });

    const createTouchEventsObservable = (touchEvents: TouchEvent[]): Observable<TouchEvent> =>
      scheduled(touchEvents, asyncScheduler);

    const createTouchEvent = (touches: Touch[], type = 'touchstart'): TouchEvent =>
      new TouchEvent(type, { touches });

    const createFingerTouch = () =>
      new Touch({
        identifier: 123,
        target: new EventTarget(),
      });

    it('should set the touch overlay style class when only one finger used', fakeAsync(() => {
      // @ts-ignore
      component.touchEventCollector = createTouchEventsObservable([
        createTouchEvent([createFingerTouch()]),
        createTouchEvent([createFingerTouch()]),
      ]);

      component.ngAfterViewInit();
      tick();

      expect(component.touchOverlayStyleClass).toBeTruthy();
    }));

    it('should NOT set the touch overlay style class when two fingers used', fakeAsync(() => {
      // @ts-ignore
      component.touchEventCollector = createTouchEventsObservable([
        createTouchEvent([createFingerTouch()]),
        createTouchEvent([createFingerTouch(), createFingerTouch()]),
        createTouchEvent([createFingerTouch()]),
      ]);

      component.ngAfterViewInit();
      tick();

      expect(component.touchOverlayStyleClass).toBeFalsy();
    }));

    it("should NOT set the touch overlay style class when touch events contain 'touchend' event", fakeAsync(() => {
      // @ts-ignore
      component.touchEventCollector = createTouchEventsObservable([
        createTouchEvent([createFingerTouch()]),
        createTouchEvent([createFingerTouch()], 'touchend'),
        createTouchEvent([createFingerTouch()]),
      ]);

      component.ngAfterViewInit();
      tick();

      expect(component.touchOverlayStyleClass).toBeFalsy();
    }));
  });
}

const configureTestingModule = (map?: MaplibreMap) =>
  TestBed.configureTestingModule({
    imports: [SbbJourneyMapsModule, NoopAnimationsModule, HttpClientModule],
    declarations: [SbbJourneyMaps],
    providers: [
      Window,
      provideCheckNoChangesConfig({ exhaustive: false }),
      {
        provide: SbbMapMarkerService,
        useValue: {
          selectMarker: () => {},
          unselectFeature: () => {},
          initStyleData: () => {},
          sources: [],
          markerCategoryMappings: { get: () => null },
        },
      },
      {
        provide: SbbMapInitService,
        useValue: {
          initializeMap: () =>
            of(
              map ??
                ({
                  isStyleLoaded: () => false,
                  on: () => {},
                  addControl: () => {},
                  resize: () => {},
                  remove: () => {},
                } as unknown as MaplibreMap),
            ),
        },
      },
    ],
  });

const setupFixtureAndComponent = (oneFingerPan: boolean = true) => {
  fixture = TestBed.createComponent(SbbJourneyMaps);
  component = fixture.componentInstance;
  component.apiKey = 'apiKey';
  component.markerOptions.markers = markers;
  component.interactionOptions.oneFingerPan = oneFingerPan;
  fixture.detectChanges();
};

interface PoiTestMap extends MaplibreMap {
  getVisibility: (layerId: string) => string | undefined;
  triggerOnceStyleData: () => void;
  triggerStyleData: () => void;
}

const setupValidatingStyle = async (): Promise<{ style: Style; errors: Error[] }> => {
  // Style validation does not require rendering or worker responses.
  const worker = new EventTarget() as Worker;
  worker.postMessage = () => {};
  worker.terminate = () => {};
  spyOn(window, 'Worker').and.returnValue(worker);
  const style = new Style({
    _getMapId: () => 1,
    _requestManager: {},
    setTerrain: () => {},
    getTerrain: () => null,
  } as unknown as MaplibreMap);
  validatingStyle = style;
  const errors: Error[] = [];
  style.on('error', (event) => errors.push(event.error));
  const loaded = new Promise<void>((resolve) => style.once('style.load', () => resolve()));
  style.loadJSON({
    version: 8,
    sources: { pois: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
    layers: [
      {
        id: 'journey-pois-first',
        type: 'circle',
        source: 'pois',
        filter: ['in', 'subCategory', 'park_rail'],
      },
      { id: 'journey-pois-first-hover', type: 'circle', source: 'pois' },
    ],
  });
  await loaded;
  return { style, errors };
};

const setupPoiMap = (validatingMap?: Style, initialLevel?: number): PoiTestMap => {
  const map = createPoiTestMap(validatingMap);
  configureTestingModule(map);
  levelSwitcherMock = {
    selectedLevel$: new BehaviorSubject<number | undefined>(initialLevel),
    visibleLevels$: of([]),
    selectedLevel: initialLevel,
    visibleLevels: [],
    changeDetectionEmitter: of(),
    onInit: (initMap: MaplibreMap) =>
      fixture.debugElement.injector.get(SbbMapLayerFilter).setMap(initMap),
    destroy: () => {},
    switchLevel: () => {},
  };
  TestBed.overrideProvider(SbbLevelSwitcher, { useValue: levelSwitcherMock });
  TestBed.overrideComponent(SbbJourneyMaps, { set: { template: '<div #map></div>' } });

  fixture = TestBed.createComponent(SbbJourneyMaps);
  component = fixture.componentInstance;
  component.apiKey = 'apiKey';
  fixture.detectChanges();
  const poiTestMap = map as PoiTestMap;
  poiTestMap.triggerStyleData();
  return poiTestMap;
};

let levelSwitcherMock: Record<string, any> & {
  selectedLevel$: BehaviorSubject<number | undefined>;
  selectedLevel: number | undefined;
};

const setSelectedLevel = (level: number | undefined): void => {
  levelSwitcherMock.selectedLevel = level;
  levelSwitcherMock.selectedLevel$.next(level);
};

const setPoiOptions = (poiOptions: any): void => {
  fixture.componentRef.setInput('poiOptions', poiOptions);
  fixture.detectChanges();
};

const markers: SbbMarker[] = [
  {
    id: 'home',
    title: 'Home Office',
    subtitle: 'My home is my castle',
    position: [7.296515, 47.069815],
    category: 'INFORMATION', // or WARNING or CUSTOM
  },
  {
    id: 'work',
    title: 'Office',
    subtitle: 'SBB Wylerpark',
    position: [7.44645, 46.961409],
    category: 'WARNING',
  },
];

const createPoiTestMap = (validatingMap?: Style): PoiTestMap => {
  const filters = new Map<string, any>();
  const visibility = new Map<string, string>();
  let styleDataHandler: (() => void) | undefined;
  let styleDataOnceHandler: (() => void) | undefined;
  const layers = [
    { id: 'journey-pois-first' },
    { id: 'journey-pois-first-hover' },
    { id: 'journey-pois-second-2d' },
    { id: 'journey-pois-second-2d-hover' },
    { id: 'journey-pois-second-3d' },
    { id: 'journey-pois-second-3d-hover' },
    { id: 'journey-pois-third-2d' },
    { id: 'journey-pois-third-3d' },
  ];
  return {
    isStyleLoaded: () => false,
    getStyle: () => ({ layers, sources: {} }),
    getFilter: (layerId: string) =>
      validatingMap && layerId.startsWith('journey-pois-first')
        ? validatingMap.getFilter(layerId)
        : filters.get(layerId),
    setFilter: (layerId: string, filter: any) => {
      if (validatingMap && layerId.startsWith('journey-pois-first')) {
        validatingMap.setFilter(layerId, filter);
      } else {
        filters.set(layerId, filter);
      }
    },
    setLayoutProperty: (layerId: string, property: string, value: string) => {
      if (property === 'visibility') {
        visibility.set(layerId, value);
      }
    },
    getVisibility: (layerId: string) => visibility.get(layerId),
    on: (event: string, handler: () => void) => {
      if (event === 'styledata') {
        styleDataHandler = handler;
      }
    },
    once: (event: string, handler: () => void) => {
      if (event === 'styledata') {
        styleDataOnceHandler = handler;
      }
    },
    triggerStyleData: () => styleDataHandler?.(),
    triggerOnceStyleData: () => styleDataOnceHandler?.(),
    addControl: () => {},
    resize: () => {},
    remove: () => {},
    getSource: () => ({
      url: 'https://example.test/poi/{z}/{x}/{y}',
      setUrl: () => {},
      setData: () => {},
    }),
    getLayer: () => undefined,
    getCenter: () => ({ lng: 0, lat: 0 }),
    getBounds: () => ({
      toArray: () => [
        [0, 0],
        [1, 1],
      ],
    }),
    getBearing: () => 0,
    getPitch: () => 0,
    getZoom: () => 10,
    getMinZoom: () => 0,
    getMaxZoom: () => 22,
  } as unknown as PoiTestMap;
};
