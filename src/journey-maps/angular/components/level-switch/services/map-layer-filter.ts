import { Injectable } from '@angular/core';
import { FilterSpecification, Map as MaplibreMap } from 'maplibre-gl';

import { SBB_POI_FIRST_HOVER_LAYER, SBB_POI_FIRST_LAYER } from '../../../services/constants';
import {
  isLegacyStyleCategoryCondition,
  replaceFilterCondition,
} from '../../../services/map/util/filter-condition-util';

const POI_LEVEL_EXPRESSION = ['case', ['has', 'level'], ['get', 'level'], 0] as const;

/** Builds `['==', ['case', ['has', 'level'], ['get', 'level'], 0], <level>]`. */
const buildPoiLevelCondition = (level: number): FilterSpecification =>
  ['==', POI_LEVEL_EXPRESSION, level] as unknown as FilterSpecification;

/** Recognizes the condition created by {@link buildPoiLevelCondition} for any numeric level. */
const isPoiLevelCondition = (condition: unknown): boolean => {
  if (!Array.isArray(condition) || condition.length !== 3 || typeof condition[2] !== 'number') {
    return false;
  }
  const template = buildPoiLevelCondition(condition[2]) as unknown[];
  return JSON.stringify(condition) === JSON.stringify(template);
};

@Injectable()
export class SbbMapLayerFilter {
  private _map!: MaplibreMap;
  private _knownLayerTypes = ['fill', 'fill-extrusion', 'line', 'symbol'];
  private _knownLvlLayerIds: string[] = [];

  setMap(map: MaplibreMap): void {
    this._map = map;
    this.collectLvlLayers();
  }

  /*
  Old style filters:
    ["all",["==",["case",["has","level"],["get","level"],0],0],["==",["geometry-type"],"Polygon"]]
    ["==", "floor", 0]
    ["!=", "floor", 0] (It's a compound predicate because of NOT)
  Shortbread style filters:
    ["all",["==",["get","level"],0],...]
   */
  setLevelFilter(level: number): void {
    this._knownLvlLayerIds.forEach((layerId) => {
      try {
        const oldFilter = this._map.getFilter(layerId) ?? undefined;
        const newFilter = this._calculateLayerFilter(oldFilter, level);
        this._map.setFilter(layerId, newFilter);
      } catch (e) {
        console.error('Failed to set new layer filter', layerId, e);
      }
    });

    this._setLayerVisibility('rokas_background_mask', level < 0);
  }

  /**
   * The highlighted pin layers are not marked as level layers in the style
   * and do not contain a level condition. In 3D mode (`level` is a number) the level condition is
   * added or replaced. In 2D mode (`level` is `undefined`) the SDK level condition is removed, so
   * the pins show all levels like the 2D POI layers. Host and category conditions are kept.
   * The style's legacy category condition is removed in both cases: a legacy-syntax child would
   * turn the combined `all` filter into a legacy filter that rejects the level expression.
   */
  setPinLevelFilter(level: number | undefined): void {
    const existingLayerIds = this._map.getStyle().layers?.map((layer) => layer.id) ?? [];
    [SBB_POI_FIRST_LAYER, SBB_POI_FIRST_HOVER_LAYER]
      .filter((layerId) => existingLayerIds.includes(layerId))
      .forEach((layerId) => {
        const newFilter = replaceFilterCondition(
          this._map.getFilter(layerId) ?? undefined,
          (condition) =>
            isPoiLevelCondition(condition) || isLegacyStyleCategoryCondition(condition),
          level === undefined ? undefined : buildPoiLevelCondition(level),
        );
        this._map.setFilter(layerId, newFilter);
      });
  }

  private _calculateLayerFilter(
    oldFilter: FilterSpecification | undefined,
    level: number | undefined,
  ): FilterSpecification | null {
    if (!Array.isArray(oldFilter) || oldFilter.length < 1) {
      return null;
    }

    const newFilter = [];
    newFilter.push(oldFilter[0]);
    let floorFound = false;
    oldFilter.slice(1).forEach((part) => {
      if (typeof part === 'string' && this._isFloorFilter(part)) {
        // "floor" in "rokas_indoor" and "geojson_walk" layers
        floorFound = true;
        newFilter.push(part);
      } else if (Array.isArray(part)) {
        let levelFound = false;
        const newInnerPart = [part[0]];
        part.slice(1).forEach((innerPart: any) => {
          const innerPartString = JSON.stringify(innerPart);
          if (this._isCaseLvlFilter(innerPartString)) {
            levelFound = true;
            newInnerPart.push(innerPart);
          } else if (this._isGetLevelFilter(innerPartString)) {
            levelFound = true;
            newInnerPart.push(innerPart);
          } else if (this._isFloorFilter(innerPartString)) {
            levelFound = true;
            // when filter: ['==', ['get','floor'], 0]
            floorFound = true;
            newInnerPart.push(innerPart);
          } else if (levelFound) {
            levelFound = false;
            newInnerPart.push(level);
          } else {
            newInnerPart.push(innerPart);
          }
        });
        newFilter.push(newInnerPart);
      } else if (floorFound) {
        floorFound = false;
        newFilter.push(level);
      } else {
        newFilter.push(part);
      }
    });
    return newFilter as FilterSpecification;
  }

  private _isCaseLvlFilter(innerPartString: string): boolean {
    return innerPartString.startsWith('["case",["has","level"],["get","level"]');
  }

  private _isGetLevelFilter(innerPartString: string): boolean {
    return innerPartString === '["get","level"]';
  }

  private _isFloorFilter(innerPartString: string): boolean {
    return innerPartString.indexOf('floor') !== -1;
  }

  collectLvlLayers(): void {
    this._knownLvlLayerIds = [];

    this._map.getStyle().layers?.forEach((layer) => {
      if (!this._knownLayerTypes.includes(layer.type)) {
        return;
      }

      const metadata = layer.metadata as Record<string, unknown> | undefined;
      const isLevelLayer = metadata?.['general.floor'] === 'level' || layer.id.endsWith('-lvl');

      if (
        isLevelLayer ||
        layer.id.startsWith('rokas_indoor') ||
        layer.id.startsWith('geojson_walk') ||
        layer.id.startsWith('rokas-walk')
      ) {
        this._knownLvlLayerIds.push(layer.id);
      }
    });
  }

  private _setLayerVisibility(layerIdPrefix: string, show: boolean): void {
    this._map.getStyle().layers?.forEach((layer) => {
      if (layer.id.startsWith(layerIdPrefix)) {
        try {
          (this._map.getLayer(layer.id) as any).visibility = show ? 'visible' : 'none';
        } catch (e) {
          console.error('Failed to set layer visibility', layer.id, e);
        }
      }
    });
  }
}
