import { Circle, CircleOptions } from '@trailence/components/map/primitives/circle';
import { MapLibrePrimitive } from './primitive';
import { GeoJSONSource } from 'maplibre-gl';
import { MapLibreUtils } from '../maplibre-utils';
import { Subscription } from 'rxjs';
import { Color } from '@trailence/utils/color';
import { MapLibre } from '../maplibre';
import { MapLibrePrimitiveEvents } from './events';
import { DEG_TO_RAD, EARTH_RADIUS, EarthPoint, RAD_TO_DEG } from '@trailence/utils/latlng';

export class MapLibreCircle extends Circle<MapLibre, MapLibreCircle> implements MapLibrePrimitive {

  constructor(id: string, position: EarthPoint, options: CircleOptions) {
    super(id, position, options, new MapLibrePrimitiveEvents<CircleOptions, MapLibreCircle>());
  }

  private subscription?: Subscription;

  protected override addPrimitiveToMap(renderer: MapLibre): void {
    renderer.getMaplibreMap()!.addSource(this.id, {
      type: 'geojson',
      data: this.getSourceData(renderer),
    });
    if (this.options.fillColor) this.addFillLayer();
    if (this.options.strokeColor) this.addStrokeLayer();
    if (this.options.radiusUnit === 'pixel') {
      this.subscription = renderer.mapState.zoom$.subscribe(() => {
        void (renderer.getMaplibreMap()!.getSource(this.id) as GeoJSONSource).setData(this.getSourceData(renderer));
      });
    }
  }

  private getSourceData(renderer: MapLibre) {
    return createCircle(
      [this.position.lng, this.position.lat],
      this.getRadiusInMeters(renderer),
    );
  }

  private getRadiusInMeters(renderer: MapLibre): number {
    if (this.options.radiusUnit === 'meter') return this.options.radius;
    return MapLibreUtils.pixelsToMeters(renderer.getMaplibreMap()!, this.options.radius);
  }

  private addFillLayer(): void {
    this.renderer!.getMaplibreMap()!.addLayer({
      id: this.id + '$fill',
      type: 'fill',
      source: this.id,
      paint: {
        'fill-color': this.options.fillColor!.toHexString(false),
        'fill-opacity': this.options.fillColor!.a,
      }
    });
  }

  private addStrokeLayer(): void {
    this.renderer!.getMaplibreMap()!.addLayer({
      id: this.id + '$stroke',
      type: 'line',
      source: this.id,
      paint: {
        'line-color': this.options.strokeColor!.toHexString(false),
        'line-opacity': this.options.strokeColor!.a,
        'line-width': this.options.strokeWidth ?? 1,
      }
    });
  }

  protected override applyNewPosition(renderer: MapLibre): void {
    void (renderer.getMaplibreMap()!.getSource(this.id) as GeoJSONSource).setData(this.getSourceData(renderer));
  }

  protected override applyNewOptions(renderer: MapLibre, previous: CircleOptions): void {
    const map = renderer.getMaplibreMap()!;
    if (!previous.fillColor && this.options.fillColor) {
      // fill added
      this.addFillLayer();
    } else if (previous.fillColor && !this.options.fillColor) {
      // fill removed
      map.removeLayer(this.id + '$fill');
    } else if (previous.fillColor && this.options.fillColor && !Color.areSame(previous.fillColor, this.options.fillColor)) {
      // fill color changed
      map.setPaintProperty(this.id + '$fill', 'fill-color', this.options.fillColor.toHexString(false));
      map.setPaintProperty(this.id + '$fill', 'fill-opacity', this.options.fillColor.a);
    }
    if (!previous.strokeColor && this.options.strokeColor) {
      // stroke added
      this.addStrokeLayer();
    } else if (previous.strokeColor && !this.options.strokeColor) {
      // stroke removed
      map.removeLayer(this.id + '$stroke');
    } else if (previous.strokeColor && this.options.strokeColor && (!Color.areSame(previous.strokeColor, this.options.strokeColor) || (previous.strokeWidth ?? 1) !== (this.options.strokeWidth ?? 1))) {
      // stroke changed
      map.setPaintProperty(this.id + '$stroke', 'line-color', this.options.strokeColor.toHexString(false));
      map.setPaintProperty(this.id + '$stroke', 'line-opacity', this.options.strokeColor.a);
      map.setPaintProperty(this.id + '$stroke', 'line-width', this.options.strokeWidth ?? 1);
    }
  }

  protected override removePrimitiveFromMap(renderer: MapLibre): void {
    this.subscription?.unsubscribe();
    if (this.options.fillColor)
      renderer.getMaplibreMap()!.removeLayer(this.id + '$fill');
    if (this.options.strokeColor)
      renderer.getMaplibreMap()!.removeLayer(this.id + '$stroke');
    renderer.getMaplibreMap()!.removeSource(this.id);
  }

  getLayersIds(): string[] {
    const ids: string[] = [];
    if (this.options.fillColor) ids.push(this.id + '$fill');
    if (this.options.strokeColor) ids.push(this.id + '$stroke');
    return ids;
  }
  getMarker(): undefined {
    return undefined;
  }

}

function createCircle(
  center: [number, number],
  radiusInMeters: number,
  points = 64
): GeoJSON.Feature<GeoJSON.Polygon> {
  const [longitude, latitude] = center;

  const coordinates: [number, number][] = [];
  const earthRadius = EARTH_RADIUS;
  const latRad = latitude * DEG_TO_RAD;
  const lonRad = longitude * DEG_TO_RAD;
  const angularDistance = radiusInMeters / earthRadius;

  for (let i = 0; i <= points; i++) {
    const bearing = 2 * Math.PI * i / points;

    const lat2 = Math.asin(
      Math.sin(latRad) * Math.cos(angularDistance) +
      Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearing)
    );

    const lon2 = lonRad + Math.atan2(
      Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latRad),
      Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(lat2)
    );

    coordinates.push([
      ((lon2 * RAD_TO_DEG + 540) % 360) - 180,
      lat2 * RAD_TO_DEG
    ]);
  }

  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [coordinates]
    }
  };
}
