import { SvgBoundsOptions, SvgBoundsPrimitive } from '@trailence/components/map/primitives/svg';
import { MapLibre } from '../maplibre';
import { MapLibrePrimitive } from './primitive';
import { ImageSource } from 'maplibre-gl';
import { EarthBBox } from '@trailence/utils/latlng';
import { MapLibrePrimitiveEvents } from './events';

export class MapLibreSvgBounds extends SvgBoundsPrimitive<MapLibre, MapLibreSvgBounds> implements MapLibrePrimitive {

  constructor(
    id: string,
    bounds: EarthBBox,
    svg: string | SVGSVGElement,
    options: SvgBoundsOptions,
  ) {
    super(id, bounds, options, new MapLibrePrimitiveEvents<SvgBoundsOptions, MapLibreSvgBounds>());
    this.url = 'svg:' + btoa(typeof svg === 'string' ? svg : svg.outerHTML);
  }

  private readonly url: string;

  protected override addPrimitiveToMap(renderer: MapLibre): void {
    renderer.getMaplibreMap()!.addLayer({
      id: this.id,
      type: 'symbol',
      layout: {
        'icon-image': this.url,
        'icon-overlap': 'always',
      },
      source: {
        type: 'geojson',
        data: {
          type: 'Polygon',
          bbox: [this.bounds.minlng, this.bounds.minlat, this.bounds.maxlng, this.bounds.maxlat],
          coordinates: [this.buildBoundsCoordinates()],
        }
      },
      paint: {
      },
    });
  }

  private buildBoundsCoordinates(): [[number,number],[number,number],[number,number],[number,number]] {
    return [
      [this.bounds.minlng, this.bounds.minlat],
      [this.bounds.maxlng, this.bounds.minlat],
      [this.bounds.maxlng, this.bounds.maxlat],
      [this.bounds.maxlng, this.bounds.maxlat],
    ];
  }

  protected override applyNewBounds(renderer: MapLibre): void {
    (renderer.getMaplibreMap()!.getSource(this.id) as ImageSource)?.setCoordinates(this.buildBoundsCoordinates());
  }

  protected override applyNewOptions(renderer: MapLibre, previous: SvgBoundsOptions): void {
    // nothing for now
  }

  protected override removePrimitiveFromMap(renderer: MapLibre): void {
    renderer.getMaplibreMap()!.removeLayer(this.id);
    renderer.getMaplibreMap()!.removeSource(this.id);
  }

  getLayersIds(): string[] {
    return [this.id];
  }
  getMarker(): undefined {
    return undefined;
  }

}
