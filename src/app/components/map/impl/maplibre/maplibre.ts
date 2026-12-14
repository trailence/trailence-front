import { addProtocol, MapLibreMap, RasterDEMSourceSpecification, RasterLayerSpecification, RasterSourceSpecification, setWorkerUrl, SourceSpecification } from 'maplibre-gl';
import { MapRenderer, MapRendererType } from '../map-renderer';
import { CircleOptions } from '../../primitives/circle';
import { MapLibreCircle } from './primitives/circle';
import { MapLibrePrimitive } from './primitives/primitive';
import { MapPrimitive } from '../../primitives/primitive';
import { EarthBBox, EarthPoint } from '@trailence/utils/latlng';
import { PolylineOptions } from '../../primitives/polyline';
import { MapLibrePolyline } from './primitives/polyline';
import { Point2D } from '@trailence/utils/geometry-utils';
import { SvgBoundsOptions } from '../../primitives/svg';
import { MapLibreSvgBounds } from './primitives/svg';
import { MapLibreUtils } from './maplibre-utils';
import { IconOptions, IconPrimitive } from '../../primitives/icon';
import { MapLibreIcon } from './primitives/icon';
import { environment } from '@env/environment';
import { assetsDependencies } from '@trailence/assets-dependencies';
import { AssetsService } from '@trailence/services/assets/assets.service';
import { RotateMode } from '../../map-state';
import { TRAILENCE_PROTOCOL } from './map-layer-protocol';
import { MapLayersService } from '@trailence/services/map/map-layers.service';
import { MapLayer } from '@trailence/services/map/layers/map-layer';
import { AbstractComponent, IdGenerator } from '@trailence/utils/component-utils';
import { Subscriptions } from '@trailence/utils/rxjs/subscription-utils';
import { HtmlMarkerOptions, HtmlMarkerPrimitive } from '../../primitives/html-marker';
import { MapLibreHtmlMarker } from './primitives/html-marker';
import { MAP_INSETS } from '../../map.component';

setWorkerUrl(environment.assetsUrl + '/' + assetsDependencies['maplibre-gl-worker']);
addProtocol('trailence', (params, abortController) => TRAILENCE_PROTOCOL.handleRequest(params, abortController));

export const RASTER_SOURCE = 'rasterSource';
export const RASTER_LAYER = 'rasterLayer';
export const HILLS_SOURCE = 'hillsSource';
export const HILLS_LAYER = 'hillsLayer';
export const TERRAIN_SOURCE = 'terrainSource';
export const OVERLAY_LAYER_PREFIX = 'overlayLayer$';
export const OVERLAY_SOURCE_PREFIX = 'overlaySource$';

export class MapLibre extends MapRenderer {

  private map?: MapLibreMap;
  private readonly _id = IdGenerator.generateId();
  private readonly subscriptions = new Subscriptions();

  public override get type(): MapRendererType { return 'maplibre'; }

  public getMaplibreMap(): MapLibreMap | undefined { return this.map; }

  public async init(mapComponent: AbstractComponent<any>, transitionFrom2d: boolean) {
    await this.injector.get(AssetsService).loadCss(assetsDependencies['maplibre-gl-css']);
    const layersService = this.injector.get(MapLayersService);
    if (this.mapState.zoom < 2) this.mapState.zoom = 2;
    return new Promise(resolve => {
      let layer = layersService.getLayerOrDefault('raster', this.mapState.tilesName);
      const dem = layersService.getDefaultLayer('raster-dem');
      const sources: {[_: string]: SourceSpecification} = {};
      sources[RASTER_SOURCE] = this.getRasterSource(layer);
      sources[HILLS_SOURCE] = this.getRasterDemSource(dem);
      sources[TERRAIN_SOURCE] = this.getRasterDemSource(dem);
      let overlays = this.mapState.overlays.map(name => layersService.getLayer(name, 'raster-overlay')).filter(o => !!o);
      for (const overlay of overlays) sources[OVERLAY_SOURCE_PREFIX + overlay.name] = this.getRasterSource(overlay);
      this.map = new MapLibreMap({
        container: this.containerId,
        center: this.mapState.center,
        zoom: this.mapState.zoom - 1,
        zoomSnap: 0.1,
        bearing: -this.mapState.bearing,
        pitch: transitionFrom2d ? 0: this.mapState.pitch3d,
        style: {
          version: 8,
          sources,
          layers: [
              {
                  id: RASTER_LAYER,
                  type: 'raster',
                  source: RASTER_SOURCE,
              },
              {
                  id: HILLS_LAYER,
                  type: 'hillshade',
                  source: HILLS_SOURCE,
                  layout: {
                    visibility: 'visible'
                  },
                  paint: {
                    'hillshade-shadow-color': '#473B24',
                    'hillshade-exaggeration': transitionFrom2d ? 0 : 1,
                  }
              },
              ...overlays.map(o => ({
                id: OVERLAY_LAYER_PREFIX + o.name,
                type: 'raster',
                source: OVERLAY_SOURCE_PREFIX + o.name,
              } as RasterLayerSpecification)),
          ],
          terrain: {
              source: TERRAIN_SOURCE,
              exaggeration: 1
          },
          sky: {},
        },
      });
      const map = this.map;
      TRAILENCE_PROTOCOL.registerMap(this._id, this.injector, map, mapComponent.visible$, this.mapState);
      const registeredImages = new Map<string, Promise<any>>();
      map.setMissingStyleImageResolver(async (id) => {
        if (!id.startsWith('svg:')) throw new Error('Unknown image: ' + id);
        const registered = registeredImages.get(id);
        if (registered) return await registered;
        const svgText = atob(id.substring(4));
        const svg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
        const image = new Image();
        const promise = new Promise((resolve) => {
            image.onload = resolve;
        });
        image.src = svg;
        registeredImages.set(id, promise);
        await promise; // Wait for the image to load
        map.addImage(id, image);
      });
      map.on('move', () => this.mapState.center = map.getCenter());
      map.on('zoom', () => this.mapState.zoom = map.getZoom() + 1);
      map.on('rotate', e => {
        if (e.originalEvent) {
          // done by user
          this.mapState.rotateMode = RotateMode.CUSTOM;
        }
        this.mapState.bearing = -map.getBearing();
      });
      map.on('pitch', () => {
        this.mapState.pitch3d = map.getPitch();
      });
      map.on('click', e => this.events.click.trigger(() => MapLibreUtils.toMapPointerEvent(this, e)));
      map.on('mousemove', e => this.events.mousePosition.trigger(() => MapLibreUtils.toMapPointerEvent(this, e)));
      map.on('style.load', e => {
        if (transitionFrom2d) {
          setTimeout(() => {
            map.flyTo({pitch: this.mapState.pitch3d, essential: true, duration: 1000});
            map.setPaintProperty(HILLS_LAYER, 'hillshade-exaggeration-transition', {duration: 1000, delay: 0});
            map.setPaintProperty(HILLS_LAYER, 'hillshade-exaggeration', 0.5);
          }, 1000);
        }
        resolve(true);
        this.subscriptions.add(this.mapState.tilesName$.subscribe(name => {
          const newLayer = layersService.getLayerOrDefault('raster', name);
          if (newLayer === layer) return;
          layer = newLayer;
          map.removeLayer(RASTER_LAYER);
          map.removeSource(RASTER_SOURCE);
          map.addSource(RASTER_SOURCE, this.getRasterSource(layer));
          map.addLayer({
            id: RASTER_LAYER,
            type: 'raster',
            source: RASTER_SOURCE,
          });
        }));
        this.subscriptions.add(this.mapState.overlays$.subscribe(names => {
          const newLayers = names.map(name => layersService.getLayer(name, 'raster-overlay')).filter(o => !!o)
          for (const newLayer of newLayers) {
            if (overlays.includes(newLayer)) continue;
            map.addSource(OVERLAY_SOURCE_PREFIX + newLayer.name, this.getRasterSource(newLayer));
            map.addLayer({
              type: 'raster',
              id: OVERLAY_LAYER_PREFIX + newLayer.name,
              source: OVERLAY_SOURCE_PREFIX + newLayer.name,
            });
          }
          for (const previous of overlays) {
            if (newLayers.includes(previous)) continue;
            map.removeLayer(OVERLAY_LAYER_PREFIX + previous.name);
            map.removeSource(OVERLAY_SOURCE_PREFIX + previous.name);
          }
          overlays = newLayers;
        }));
      });
    });
  }

  private getRasterSource(layer: MapLayer): RasterSourceSpecification {
    return {
      type: 'raster',
      tiles: ['trailence://' + this._id + '/' + layer.name + '/{x}/{y}/{z}'],
      tileSize: layer.tileSize * layer.tileResolution,
      attribution: layer.attribution,
      minzoom: Math.max(1, layer.minZoom),
      maxzoom: layer.maxZoom,
    }
  }

  private getRasterDemSource(layer: MapLayer): RasterDEMSourceSpecification {
    return {
      type: 'raster-dem',
      tiles: ['trailence://' + this._id + '/' + layer.name + '/{x}/{y}/{z}'],
      tileSize: layer.tileSize * layer.tileResolution,
      attribution: layer.attribution,
      minzoom: Math.max(1, layer.minZoom),
      maxzoom: layer.maxZoom,
      encoding: layer.demEncoding,
    }
  }

  public transitionTo2d(): Promise<any> {
    return new Promise((resolve) => {
      const pitch = this.mapState.pitch3d;
      this.setPitch(0, 900);
      this.map?.setPaintProperty(HILLS_LAYER, 'hillshade-exaggeration-transition', {duration: 900, delay: 0});
      this.map?.setPaintProperty(HILLS_LAYER, 'hillshade-exaggeration', 0);
      setTimeout(() => {
        this.mapState.pitch3d = pitch;
        resolve(null);
      }, 1000);
    });
  }

  protected override destroyMap(): void {
    this.subscriptions.unsubscribe();
    TRAILENCE_PROTOCOL.unregisterMap(this._id);
    this.map?.remove();
    this.map = undefined;
  }

  public override invalidateSize(): void {
    this.map?.resize();
  }

  public override bringToFront(primitive: MapPrimitive<any, MapRenderer, any>): void {
    (primitive as unknown as MapLibrePrimitive).getLayersIds().forEach(id => this.map?.moveLayer(id));
  }

  public override getBounds(): EarthBBox | undefined {
    return this.map ? MapLibreUtils.fromMapLibreBounds(this.map.getBounds()) : undefined;
  }
  public override fitBounds(bounds: EarthBBox, flying: boolean): this {
    this.map?.fitBounds(MapLibreUtils.toMapLibreBounds(bounds), {
      animate: flying,
      essential: flying,
      padding: {
        top: MAP_INSETS.top,
        bottom: MAP_INSETS.bottom,
        left: MAP_INSETS.left,
        right: MAP_INSETS.right,
      }
    });
    return this;
  }

  public override goTo(center: EarthPoint, zoom: number | undefined, flying: boolean): void {
    if (flying) this.map?.flyTo({center, zoom, essential: true});
    else this.map?.jumpTo({center, zoom});
  }

  public override ensurePointVisible(lngLat: EarthPoint, flying: boolean): void {
    if (!this.map) return;
    const { width, height } = this.map.getContainer().getBoundingClientRect();
    const point = this.map.project(lngLat);
    const padding = 75;
    let dx = 0;
    let dy = 0;
    if (point.x < padding) {
      dx = padding - point.x;
    } else if (point.x > width - padding) {
      dx = width -padding - point.x;
    }

    if (point.y < padding) {
      dy = padding - point.y;
    } else if (point.y > height - padding) {
      dy = height - padding - point.y;
    }

    if (dx !== 0 || dy !== 0) {
      this.map.panBy([dx, dy], {
        animate: flying,
        essential: flying,
      });
    }
  }

  public override getMinZoom(): number {
    return (this.map?.getMinZoom() ?? 0) + 1;
  }
  public override getMaxZoom(): number {
    return (this.map?.getMaxZoom() ?? 0) + 1;
  }
  public override setZoom(zoom: number, animate: boolean): void {
    if (animate) this.map?.flyTo({zoom: zoom - 1, essential: true});
    else this.map?.setZoom(zoom - 1);
  }

  public override setBearing(bearing: number, animate: boolean): void {
    if (animate) this.map?.flyTo({bearing: -bearing, essential: true});
    else this.map?.setBearing(-bearing);
  }
  public override setPitch(pitch: number, animate: number | undefined): void {
    if (animate) this.map?.flyTo({pitch: pitch, duration: animate, essential: true});
    else this.map?.setPitch(pitch);
  }

  public override createCircle(id: string, position: EarthPoint, options: CircleOptions) {
    return new MapLibreCircle(id, position, options);
  }

  public override createPolyline(id: string, positions: EarthPoint[][], options: PolylineOptions) {
    return new MapLibrePolyline(id, positions, options);
  }

  public override createSvgBounds(id: string, bounds: EarthBBox, svg: string | SVGSVGElement, options: SvgBoundsOptions) {
    return new MapLibreSvgBounds(id, bounds, svg, options);
  }

  public override createIcon(id: string, position: EarthPoint, options: IconOptions): IconPrimitive<any, any> {
    return new MapLibreIcon(id, position, options);
  }

  public override createHtmlMarker(id: string, position: EarthPoint, options: HtmlMarkerOptions): HtmlMarkerPrimitive<any, any> {
    return new MapLibreHtmlMarker(id, position, options);
  }

  public override getViewportSize(): Point2D | undefined {
    const container = this.map?.getContainer();
    if (!container) return undefined;
    return {x: container.clientWidth, y: container.clientHeight};
  }

  public override projectToViewport(point: EarthPoint): Point2D {
    return this.map!.project(point);
  }

  public override unprojectFromViewport(point: Point2D): EarthPoint {
    return this.map!.unproject([point.x, point.y]);
  }

  public override getPointWithOffset(point: EarthPoint): EarthPoint {
    return point;
  }
  public override needsPointWithOffset(): boolean {
    return false;
  }

  private _loopListeners?: (() => void)[];
  public trigger(listener: () => void): void {
    if (this._loopListeners === undefined) {
      this._loopListeners = [listener];
      setTimeout(() => this._loop(), 1);
    } else {
      this._loopListeners.push(listener);
    }
  }
  private _loop(): void {
    if (this._loopListeners === undefined || !this.map) return;
    const listeners = this._loopListeners;
    this._loopListeners = undefined;
    for (const listener of listeners) listener();
  }

}
