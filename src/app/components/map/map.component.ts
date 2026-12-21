import { Component, ElementRef, Input, SimpleChanges } from '@angular/core';
import { AbstractComponent, IdGenerator } from '@trailence/utils/component-utils';
import { MapState, RotateMode } from './map-state';
import { MapRendererInitializer } from './impl/map-renderer-initializer';
import { BehaviorSubject, combineLatest, concat, debounceTime, distinctUntilChanged, filter, firstValueFrom, map, Observable, of, switchMap, takeWhile, timeout } from 'rxjs';
import { MapRenderer } from './impl/map-renderer';
import { AnyMapElement } from './map-element';
import { MapElementsRenderer } from './map-elements-renderer';
import { createMyGeoLocationCursor } from './elements/geo-location-cursor';
import { MapTool, MapToolGroup } from './map-tool';
import { MapTools } from './map-tools';
import { MapStateHistoryService } from '@trailence/services/map/map-state-history.service';
import { CenterMapOnMyPositionTool, GeolocationToolGroup, ShowMyGeolocationTool } from './tools/geolocation-tools';
import { TraceRecorderService } from '@trailence/services/trace-recorder/trace-recorder.service';
import { bboxDistance, bboxPadRatio, bearing, distance, EarthBBox, EarthPoint, extendBBox, projectEarthBBoxForZoom, unprojectToEarthBBoxForZoom } from '@trailence/utils/latlng';
import { bbox2D, bbox2DContainsBBox2D, bbox2DPadding, extendBBox2D } from '@trailence/utils/geometry-utils';
import { MapEvents } from './map-events';
import { ToolbarComponent } from '../menus/toolbar/toolbar.component';
import { Trail } from '@trailence/model/trail';
import { MapLayersService } from '@trailence/services/map/map-layers.service';
import { combineLatestSafe } from '@trailence/utils/rxjs/combineLatestSafe';
import { IpGeolocationService } from '@trailence/services/geolocation/ip-geolocation.service';
import { getLogger } from '@trailence/utils/console';
import { BrowserService } from '@trailence/services/browser/browser.service';
import { filterTimeout } from '@trailence/utils/rxjs/filter-timeout';
import { MotionService } from '@trailence/services/motion/motion.service';
import { debounceTimeExtended } from '@trailence/utils/rxjs/debounce-time-extended';
import { GeolocationService } from '@trailence/services/geolocation/geolocation.service';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { PointDto } from '@trailence/model/dto/point';

const logger = getLogger('map.component');

export interface MapOptions {
  geoLocationDisabled?: boolean;
  autoFollowMyPosition?: boolean;
  disableToggleShowPosition?: boolean;
}

export const MY_GEOLOCATION_SOURCE_ID = 'my-geolocation';
export const FIT_BOUNDS_PAD_RATIO = 0.05;
export const MAP_INSETS = {
  top: 57,
  bottom: 30,
  left: 47,
  right: 47
};

@Component({
  selector: 'app-map',
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
  imports: [
    ToolbarComponent,
  ],
})
export class MapComponent extends AbstractComponent<undefined> {

  @Input() mapId?: string;
  @Input() elements$?: Observable<AnyMapElement[]>;
  @Input() options: MapOptions = {};
  @Input() tools$?: Observable<{groups?: MapToolGroup[], tools?: MapTool[]}>;

  @Input() downloadMapTrail?: Trail;

  readonly _containerId = IdGenerator.generateId('map-');
  private _state?: MapState;
  private _mapInit?: MapRendererInitializer;
  private readonly _map$ = new BehaviorSubject<MapRenderer | undefined>(undefined);
  private readonly _elementsRenderer = new MapElementsRenderer(this.injector, this._map$);
  readonly _tools = new MapTools();
  private readonly _fullscreen$ = new BehaviorSubject<boolean>(false);

  public readonly events = new MapEvents();

  public get renderer$(): Observable<MapRenderer | undefined> { return this._map$; }
  public get renderer(): MapRenderer | undefined { return this._map$.value; }

  public get state(): MapState | undefined { return this._state; }
  public get fullscreen$(): Observable<boolean> { return this._fullscreen$; }

  public get mapElements$(): Observable<AnyMapElement[]> { return this._elementsRenderer.elements$; }

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

  protected override onChangesBeforeCheckComponentState(changes: SimpleChanges): void {
    if (changes['elements$']) {
      if (this.elements$) this._elementsRenderer.setSource({id: 'input', elements$: this.elements$});
      else this._elementsRenderer.removeSource('input');
    }
    if (changes['tools$']) {
      this._tools.reset(this.tools$);
    }
  }

  protected override initComponent(): void {
    const toolsGroups: MapToolGroup[] = [];
    const tools: MapTool[] = [];
    if (this.options.geoLocationDisabled !== true) {
      toolsGroups.push(GeolocationToolGroup);
      if (this.options.disableToggleShowPosition !== true)
        tools.push(new ShowMyGeolocationTool());
      tools.push(new CenterMapOnMyPositionTool());
      this._elementsRenderer.setSource({id: MY_GEOLOCATION_SOURCE_ID, elements$: of([createMyGeoLocationCursor(this.injector)])});
    }
    if (this.elements$) this._elementsRenderer.setSource({id: 'input', elements$: this.elements$});
    this._state = new MapState(this.mapId);
    this.injector.get(MapLayersService).applyDarkMap(this.injector.get(ElementRef).nativeElement);
    this._mapInit = new MapRendererInitializer(this.injector, this._containerId, this._state, this, this.events, this._map$);
    this.injector.get(MapStateHistoryService).register(this._state, this.visible$);
    this._tools.init(this.whenVisible, this.tools$, this.injector, this, toolsGroups, tools);
    this.initState();
    this.initRotation();
    this.whenVisible.subscribe(this.injector.get(BrowserService).resize$.pipe(debounceTime(500)), () => this.invalidateSize(), true);
    this.ngZone.runOutsideAngular(() => {
      this.visible$.subscribe(visible => {
        if (visible) {
          setTimeout(() => this.invalidateSize(), 0);
        } else {
          this.exitFullScreen();
        }
      });
    });
  }

  protected override destroyComponent(): void {
    if (this._state)
      this.injector.get(MapStateHistoryService).unregister(this._state);
    this._tools.destroy();
    this._state?.destroy();
    this._mapInit?.destroy();
    this._elementsRenderer.destroy();
  }

  public setSource(id: string, elements$: Observable<AnyMapElement[]>): Observable<AnyMapElement[]> | undefined {
    return this._elementsRenderer.setSource({id, elements$});
  }

  public setRotation(mode: RotateMode, bearing: number | undefined = undefined, animated = false): void {
    if (!this._state) return;
    this._state.rotateMode = mode;
    if (mode === RotateMode.NORTH) bearing = 0;
    else bearing ??= this._state.bearing;
    this._map$.value?.setBearing(bearing, animated);
    const traceRecorder = this.injector.get(TraceRecorderService);
    if (traceRecorder.recording) traceRecorder.setRotateMode(mode);
  }

  public async ensureVisible(element: AnyMapElement, padPixels = 10, flying: boolean = true, allowChangeZoom: boolean = true) {
    const elementBounds = await firstValueFrom(element.fitBounds$);
    if (!elementBounds) return;
    const renderer = this.renderer;
    if (!renderer) return;
    const viewport = renderer.getViewportSize();
    if (!viewport) return;
    const visibleBox = {
      minX: MAP_INSETS.left,
      minY: MAP_INSETS.top,
      maxX: viewport.x - MAP_INSETS.right,
      maxY: viewport.y - MAP_INSETS.bottom,
    };
    const nw2d = renderer.projectToViewport({lat: elementBounds.maxlat, lng: elementBounds.minlng});
    const se2d = renderer.projectToViewport({lat: elementBounds.minlat, lng: elementBounds.maxlng});
    const elementBox = bbox2DPadding(bbox2D(nw2d, se2d), padPixels);
    if (bbox2DContainsBBox2D(visibleBox, elementBox)) return;
    if (allowChangeZoom) {
      const targetPixelsBox = extendBBox2D(visibleBox, elementBox);
      const nw = renderer.unprojectFromViewport({x: targetPixelsBox.minX, y: targetPixelsBox.minY});
      const se = renderer.unprojectFromViewport({x: targetPixelsBox.maxX, y: targetPixelsBox.maxY});
      renderer.fitBounds({minlat: se.lat, maxlat: nw.lat, minlng: nw.lng, maxlng: se.lng}, flying);
    } else {
      const moveX = elementBox.minX < visibleBox.minX ? visibleBox.minX - elementBox.minX : (elementBox.maxX > visibleBox.maxX ? visibleBox.maxX - elementBox.maxX : 0);
      const moveY = elementBox.minY < visibleBox.minY ? visibleBox.minY - elementBox.minY : (elementBox.maxY > visibleBox.maxY ? visibleBox.maxY - elementBox.maxY : 0);
      const center = renderer.unprojectFromViewport({x: viewport.x / 2 - moveX, y: viewport.y / 2 - moveY});
      renderer.goTo(center, renderer.mapState.zoom, flying);
    }
  }

  private invalidateSize(): void {
    this.changesDetection.detectChanges(() => {
      this._map$.value?.invalidateSize();
    });
  }

  public enterFullScreen(): void {
    const ionApp = document.getElementsByTagName('ion-app')[0];
    if (!ionApp) return;
    const container = document.createElement('DIV');
    container.id = 'map-fullscreen-' + this._containerId;
    container.className = 'map-full-screen';
    this.injector.get(MapLayersService).applyDarkMap(container);
    ionApp.appendChild(container);
    const nativeElement = this.injector.get(ElementRef).nativeElement;
    while (nativeElement.children.length > 0)
      container.appendChild(nativeElement.children.item(0));
    this.invalidateSize();
    this._fullscreen$.next(true);
  }

  public exitFullScreen(): void {
    const container = document.getElementById('map-fullscreen-' + this._containerId);
    if (!container) return;
    const nativeElement = this.injector.get(ElementRef).nativeElement;
    while (container.children.length > 0)
      nativeElement.appendChild(container.children.item(0));
    container.remove();
    this.invalidateSize();
    this._fullscreen$.next(false);
  }

  public toggleFullScreen(): void {
    if (this._fullscreen$.value) this.exitFullScreen(); else this.enterFullScreen();
  }

  private initState(): void {
    // if the map state stays at pos {0, 0} and zoom 2, default to elements fitBounds, or user location
    let userPosition: boolean = false;
    this.visible$.pipe(
      filter(visible => visible),
      switchMap(() => this._elementsRenderer.elements$),
      filter(elements => elements.length > 0),
      switchMap(elements => combineLatestSafe(elements.map(e => e.fitBounds$))),
      map(bounds => bounds.filter(b => !!b && bboxDistance(b) > 10) as EarthBBox[]),
      filterTimeout(bounds => bounds.length > 0, 1500, () => [] as EarthBBox[]),
      takeWhile(bounds => bounds.length === 0, true),
    ).subscribe(bounds => {
      const isInitial = this._state?.center?.lat === 0 && this._state?.center?.lng === 0 && this._state?.zoom === 2;
      if (bounds.length > 0 && (isInitial || userPosition)) {
        let b = bounds[0];
        for (let i = 1; i < bounds.length; ++i) b = extendBBox(b, bounds[i]);
        b = bboxPadRatio(b, FIT_BOUNDS_PAD_RATIO);
        this._map$.value?.fitBounds(b, false);
      } else if (bounds.length === 0 && isInitial && !userPosition) {
        // user location
        this.injector.get(IpGeolocationService).getIpGeolocation()
        .subscribe(location => {
          if (location && this._state?.center?.lat === 0 && this._state?.center?.lng === 0 && this._state?.zoom === 2) {
            logger.info('Move map to user position', location);
            userPosition = true;
            this._map$.value?.goTo(location, 10, true);
          }
        });
      }
    });
  }

  private initRotation(): void {
    const recorder = this.injector.get(TraceRecorderService);
    const motion = this.injector.get(MotionService);
    const geolocation = this.injector.get(GeolocationService);
    let recordingStarted = false;
    let previousPositions: EarthPoint[] | undefined;
    combineLatest([
      recorder.current$.pipe(
        map(r => !!r),
        distinctUntilChanged(),
      ),
      geolocation.watched$.pipe(debounceTimeExtended(0, 100, 10, (p,n) => !!p !== !!n)),
      this._state!.rotateMode$.pipe(
        switchMap(mode => mode === RotateMode.DEVICE_ORIENTATION ?
          concat(
            of(undefined),
            motion.bearing$.pipe(
              timeout({first: 10000, with: () => of(null)}),
              debounceTimeExtended(0, 100, 5),
            )
          ).pipe(map(bearing => ({mode, bearing})))
          : of({mode, bearing: undefined})
        ),
      ),
    ]).subscribe(([recording, position, rotation]) => {
      if (recording) {
        if (!recordingStarted) {
          const rotateMode = recorder.getRotateMode();
          if (rotateMode) this.setRotation(rotateMode);
          recordingStarted = true;
        }
      } else {
        recordingStarted = false;
      }
      if (rotation.mode === RotateMode.HEADING) {
        previousPositions = this.handleRotationHeading(position, previousPositions);
      } else if (rotation.mode === RotateMode.DEVICE_ORIENTATION && rotation.bearing !== undefined) {
        if (rotation.bearing === null) {
          void import('@ionic/angular/toast-controller')
          .then(m => this.injector.get(m.ToastController).create({
            message: this.injector.get(I18nService).texts.mapRotate.noDeviceOrientation,
            duration: 5000,
          }))
          .then(t => t.present());
          this.setRotation(RotateMode.NORTH);
        } else if (this._state!.bearing !== rotation.bearing) {
          this.setRotation(RotateMode.DEVICE_ORIENTATION, rotation.bearing, true);
        }
      }
    });
  }

  private handleRotationHeading(watched: PointDto | undefined, previousPositions: EarthPoint[] | undefined): EarthPoint[] | undefined {
    if (!watched) {
      this.setRotation(RotateMode.NORTH, 0, true);
      return undefined;
    }
    let heading = undefined;// watched.h;
    if (typeof heading !== 'number' && watched.l !== undefined && watched.n !== undefined) {
      previousPositions ??= [];
      const currentPos = {lat: watched.l, lng: watched.n};
      for (let i = previousPositions.length - 1; i >= 0; --i) {
        if (distance(currentPos, previousPositions[i]) >= 5) {
          heading = bearing(previousPositions[i], currentPos);
          if (i > 0) previousPositions.splice(0, i);
          break;
        }
      }
      previousPositions.push(currentPos);
    } else {
      previousPositions = undefined;
    }
    if (typeof heading === 'number' && this._state!.bearing !== heading) {
      this.setRotation(RotateMode.HEADING, heading, true);
      return previousPositions;
    }
    return previousPositions;
  }

}
