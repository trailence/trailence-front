import { Injector } from '@angular/core';
import { MapLayersService } from '@trailence/services/map/map-layers.service';
import { NetworkService } from '@trailence/services/network/network.service';
import { AddProtocolResponseData, GetResourceResponse, MapLibreMap, RequestParameters } from 'maplibre-gl';
import { filter, Observable, Subscription, switchMap } from 'rxjs';
import { HILLS_SOURCE, OVERLAY_SOURCE_PREFIX, RASTER_SOURCE, TERRAIN_SOURCE } from './maplibre';
import { getLogger } from '@trailence/utils/console';
import { MapState } from '../../map-state';

const logger = getLogger('maplibre-protocol');

export class MapLibreTrailenceProtocol {

  private readonly _maps = new Map<string, MapRegistration>();

  async handleRequest(params: RequestParameters, abortController: AbortController): Promise<GetResourceResponse<AddProtocolResponseData>> {
    const path = params.url.split('://')[1].split('/');
    if (path.length !== 5) throw new Error('Invalid trailence URL: ' + params.url);
    const mapId = path[0];
    const map = this._maps.get(mapId);
    if (!map) throw new Error('Map not registered');
    const layer = map.injector.get(MapLayersService).getLayer(path[1]);
    if (!layer) throw new Error('Layer not found: ' + path[1] + ' for url ' + params.url);
    const x = Number.parseInt(path[2]);
    const y = Number.parseInt(path[3]);
    const z = Number.parseInt(path[4]);
    if (Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(z)) throw new Error('Invalid trailence URL: ' + params.url);
    if (abortController.signal.aborted) throw new Error('Request aborted');
    const tile = await layer.getTileOrFallback(x, y, z, () => abortController.signal.aborted);
    if (abortController.signal.aborted) throw new Error('Request aborted');
    const data = await tile.toArrayBuffer();
    if (tile.type !== 'online' && tile.type !== 'not-found') {
      map.networkSubscription ??= map.injector.get(NetworkService).internet$.pipe(
        filter(available => available),
        switchMap(() => map.visible$),
        filter(visible => visible),
      ).subscribe(() => {
        map.networkSubscription?.unsubscribe();
        map.networkSubscription = undefined;
        try {
          map.maplibre.refreshTiles(RASTER_SOURCE);
          // https://github.com/maplibre/maplibre-gl-js/pull/8796
          // https://github.com/maplibre/maplibre-gl-js/pull/8872
          map.maplibre.refreshTiles(HILLS_SOURCE);
          map.maplibre.refreshTiles(TERRAIN_SOURCE);
          map.state.overlays.forEach(name => map.maplibre.refreshTiles(OVERLAY_SOURCE_PREFIX + name));
        } catch (e) {
          logger.error('error refreshing tiles', e);
        }
      });
    }
    if (abortController.signal.aborted) throw new Error('Request aborted');
    return {data};
  }

  public registerMap(id: string, injector: Injector, maplibre: MapLibreMap, visible$: Observable<boolean>, state: MapState): void {
    if (this._maps.has(id)) return;
    this._maps.set(id, {id, injector, maplibre, visible$, state});
  }

  public unregisterMap(id: string): void {
    const m = this._maps.get(id);
    if (m) {
      this._maps.delete(id);
      m.networkSubscription?.unsubscribe();
    }
  }
}

export const TRAILENCE_PROTOCOL = new MapLibreTrailenceProtocol();

interface MapRegistration {
  id: string;
  injector: Injector;
  maplibre: MapLibreMap;
  visible$: Observable<boolean>;
  networkSubscription?: Subscription;
  state: MapState;
}
