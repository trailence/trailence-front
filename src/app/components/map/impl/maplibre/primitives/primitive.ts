import { Marker } from 'maplibre-gl';

export interface MapLibrePrimitive {

  getLayersIds(): string[];
  getMarker(): Marker | undefined;

}
