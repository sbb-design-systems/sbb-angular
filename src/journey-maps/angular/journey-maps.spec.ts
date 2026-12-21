import { HttpClientModule } from '@angular/common/http';
import { provideCheckNoChangesConfig, SimpleChange } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Map as MaplibreMap } from 'maplibre-gl';
import { asyncScheduler, Observable, of, scheduled } from 'rxjs';

import { SbbJourneyMaps } from './journey-maps';
import { SbbJourneyMapsModule } from './journey-maps.module';
import { SbbMarker } from './model/marker';
import { SbbMapInitService } from './services/map/map-init-service';
import { SbbMapMarkerService } from './services/map/map-marker-service';

let component: SbbJourneyMaps;
let fixture: ComponentFixture<SbbJourneyMaps>;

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

describe('JourneyMapsClientComponent#poiOptions', () => {
  it('updates categories without reloading the source when obsolete options change', () => {
    let styleLoaded = () => {};
    const source = {
      url: '/data/journey_pois.json',
      setUrl: jasmine.createSpy('setUrl'),
      setData: () => {},
    };
    const setFilter = jasmine.createSpy('setFilter');
    const map = {
      isStyleLoaded: () => false,
      getStyle: () => ({ layers: [], sources: {} }),
      getZoom: () => 10,
      getMinZoom: () => 0,
      getMaxZoom: () => 22,
      getCenter: () => ({ lng: 0, lat: 0 }),
      getBounds: () => ({ toArray: () => [] }),
      getBearing: () => 0,
      getPitch: () => 0,
      isSourceLoaded: () => false,
      getSource: () => source,
      getLayer: () => undefined,
      getFilter: () => undefined,
      setFilter,
      setLayoutProperty: () => {},
      on: (event: string, callback: () => void) => {
        if (event === 'styledata') {
          styleLoaded = callback;
        }
      },
      once: () => {},
      addControl: () => {},
      resize: () => {},
      remove: () => {},
    };

    configureTestingModule();
    TestBed.overrideProvider(SbbMapInitService, { useValue: { initializeMap: () => of(map) } });
    TestBed.overrideProvider(SbbMapMarkerService, {
      useValue: {
        initStyleData: () => {},
        updateMarkers: () => {},
        sources: [],
        selectMarker: () => {},
        unselectFeature: () => {},
        markerCategoryMappings: { get: () => null },
      },
    });

    fixture = TestBed.createComponent(SbbJourneyMaps);
    component = fixture.componentInstance;
    component.apiKey = 'apiKey';
    expect(component.poiOptions).toEqual({
      categories: [],
      environment: 'prod',
      includePreview: false,
      baseInteractivityEnabled: true,
    });
    fixture.componentRef.setInput('poiOptions', { categories: [], environment: 'prod' });
    fixture.detectChanges();
    styleLoaded();
    setFilter.calls.reset();

    const updatedOptions = {
      categories: ['bakery'],
      environment: 'int',
      includePreview: true,
    };
    fixture.componentRef.setInput('poiOptions', updatedOptions);
    component.ngOnChanges({
      poiOptions: new SimpleChange(
        { categories: [], environment: 'prod', includePreview: false },
        updatedOptions,
        false,
      ),
    });

    expect(source.setUrl).not.toHaveBeenCalled();
    expect(setFilter).toHaveBeenCalledWith('journey-pois', [
      'in',
      ['get', 'subCategory'],
      ['literal', ['bakery']],
    ]);
    expect(component.poiOptions.environment).toBe('int');
    expect(component.poiOptions.includePreview).toBeTrue();

    const previewDisabled = { ...updatedOptions, includePreview: false };
    fixture.componentRef.setInput('poiOptions', previewDisabled);
    component.ngOnChanges({
      poiOptions: new SimpleChange(updatedOptions, previewDisabled, false),
    });
    expect(source.setUrl).not.toHaveBeenCalled();
    fixture.destroy();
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

const configureTestingModule = () =>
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
          markerCategoryMappings: { get: () => null },
        },
      },
      {
        provide: SbbMapInitService,
        useValue: {
          initializeMap: () =>
            of({
              isStyleLoaded: () => false,
              on: () => {},
              addControl: () => {},
              resize: () => {},
              remove: () => {},
            } as unknown as MaplibreMap),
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
