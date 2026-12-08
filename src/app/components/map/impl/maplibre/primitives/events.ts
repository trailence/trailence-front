import { MapPrimitive, MapPrimitiveEvents } from '@trailence/components/map/primitives/primitive';
import { MapLibre } from '../maplibre';
import { MapLibrePrimitive } from './primitive';
import { MapLibreUtils } from '../maplibre-utils';

export class MapLibrePrimitiveEvents<O, P extends MapPrimitive<O, MapLibre, P> & MapLibrePrimitive> extends MapPrimitiveEvents<O, MapLibre, P> {

  constructor() {
    super();
    this.addedToMap.addListener(e => {
      const map = e.renderer.getMaplibreMap()!;
      for (const layerId of e.primitive.getLayersIds()) {
        map.on('mousemove', layerId, e2 => {
          this.hover.trigger(() => ({primitive: e.primitive, pointerEvent: MapLibreUtils.toMapPointerEvent(e.renderer, e2), hover: true}));
        });
        map.on('mouseleave', layerId, e2 => {
          this.hover.trigger(() => ({primitive: e.primitive, pointerEvent: MapLibreUtils.toMapPointerEvent(e.renderer, e2), hover: false}));
        });
        map.on('click', layerId, e2 => {
          this.click.trigger(() => ({primitive: e.primitive, pointerEvent: MapLibreUtils.toMapPointerEvent(e.renderer, e2)}));
        });
      }
      const marker = e.primitive.getMarker();
      if (marker) {
        marker.on('click', e2 => {
          const mapEvent = {
            lngLat: marker.getLngLat(),
            point: marker.getOffset(),
            originalEvent: e2.originalEvent,
          };
          this.click.trigger(() => ({primitive: e.primitive, pointerEvent: MapLibreUtils.toMapPointerEvent(e.renderer, mapEvent)}));
        });
      }
    });
  }

}
