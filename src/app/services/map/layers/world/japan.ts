import { Injector } from '@angular/core';
import { MapLayer } from '../map-layer';
import { Observable } from 'rxjs';
import { DefaultMapLayer } from '../default-map-layer';

export function createJapanLayers(injector: Injector): (MapLayer | {name: string, layer$: Observable<MapLayer | undefined>})[] {
  return [
    new DefaultMapLayer(injector, {
      name: 'gsi-topo',
      displayName: 'GSI Topo',
      type: 'raster',
      urlTemplate: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png',
      maxZoom: 18,
      attribution: '<a href="https://www.gsi.go.jp/" target="_blank">GSI</a>',
      maxConcurrentRequests: 2,
      mimeFormat: 'image/png',
      example: 'gsi-topo.png',
      regional: {code: 'ja'},
      downloadType: 'angular',
    }),
    new DefaultMapLayer(injector, {
      name: 'gsi-sat',
      displayName: 'GSI Satellite',
      type: 'raster',
      urlTemplate: 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg',
      minZoom: 2,
      maxZoom: 18,
      attribution: '<a href="https://www.gsi.go.jp/" target="_blank">GSI</a>',
      maxConcurrentRequests: 2,
      mimeFormat: 'image/jpeg',
      example: 'gsi-sat.jpg',
      regional: {code: 'ja'},
      downloadType: 'angular',
    }),
  ];
}
