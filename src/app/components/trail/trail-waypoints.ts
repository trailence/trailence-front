import { BehaviorSubject, Subscription, switchMap } from 'rxjs';
import { Track } from '@trailence/model/track';
import { Trail } from '@trailence/model/trail';
import { PointReference } from '@trailence/model/point-reference';
import { TrailSelection } from './trail-selection';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { Photo } from '@trailence/model/photo';
import { Arrays } from '@trailence/utils/arrays';
import { OfflineMapService } from '@trailence/services/map/offline-map.service';
import { TrackWayPoint } from '@trailence/utils/track-waypoints/track-waypoint';
import { WayPointFromTrack } from '@trailence/utils/track-waypoints/waypoints-from-track';
import { BreakPoint } from '@trailence/utils/track-waypoints/breakpoints';
import { GuidepostWayPoint } from '@trailence/utils/track-waypoints/guideposts';
import { OsmWayIntersection } from '@trailence/utils/track-waypoints/way-intersection';
import { PRIMARY_TRACK_COLOR } from './trail-colors';
import { MapTrackPath } from '../map/elements/map-track-path';
import { distance, EarthPoint, samePositionRound } from '@trailence/utils/latlng';
import { MapTrackAnchors } from '../map/elements/map-track-anchors';
import { Color } from '@trailence/utils/color';
import { anchorArrivalBorderColor, anchorArrivalFillColor, anchorArrivalTextColor, anchorBorderColor, anchorBreakBorderColor, anchorBreakFillColor, anchorBreakTextColor, anchorDepartureBorderColor, anchorDepartureFillColor, anchorDepartureTextColor, anchorFillColor, anchorTextColor, createMapAnchorDataUrl } from '../map/utils/map-anchor-svg';

export class TrailsWaypoints {

  trails: TrailWaypoints[] = [];
  changes$ = new BehaviorSubject<any>(undefined);

  public showBreaksOnMapLocked = false;
  public showWaypointsOnMap = true;

  private photosWithPosition: {photos: Photo[], point: EarthPoint}[] = [];

  constructor(
    private readonly selection: TrailSelection,
    public readonly i18n: I18nService,
    public readonly mapService: OfflineMapService,
  ) {}

  public reset(): void {
    this.update([]);
  }

  public update(trails: {trail: Trail, track: Track, recording: boolean, mapTrack: MapTrackPath, mapTrackAnchors: MapTrackAnchors}[]): void {
    const toRemove = [...this.trails];
    const newTrails: TrailWaypoints[] = [];
    for (const trail of trails) {
      const index = toRemove.findIndex(t => t.trail.owner === trail.trail.owner && t.trail.uuid === trail.trail.uuid && t.track.uuid === trail.track.uuid);
      if (index >= 0) {
        const t = toRemove[index];
        newTrails.push(t);
        toRemove.splice(index, 1);
        t.trail = trail.trail;
        t.track = trail.track;
        t.mapTrack = trail.mapTrack;
        t.mapTrackAnchors = trail.mapTrackAnchors;
        t.recording = trail.recording;
      } else {
        newTrails.push(new TrailWaypoints(this, trail.trail, trail.track, trail.recording, trail.mapTrack, trail.mapTrackAnchors, this.photosWithPosition, () => this.wayPointsUpdated()));
      }
    }
    for (const t of toRemove) t.destroy();
    this.trails = newTrails;
    this.trails.forEach(t => t.mapTrackAnchors.showWayPoints = this.showWaypointsOnMap ? t.mapTrack.color : undefined);
    this.updateElementsShown();
  }

  public updateElementsShown(): void {
    this.updateBreakpointsShown();
    this.updateGuidepostsShown();
    this.changes$.next(true);
  }

  private updateBreakpointsShown(): void {
    if (this.canShowBreaksOnMap()) {
      const multiple = this.trails.filter(t => t.showBreaks).length > 1;
      for (const t of this.trails) {
        t.mapTrackAnchors.showBreaks = t.showBreaks ? (multiple ? t.mapTrack.color.copy().setAlpha(0.66) : Color.parse(anchorBreakFillColor)) : undefined;
      }
    } else {
      for (const t of this.trails) t.mapTrackAnchors.showBreaks =undefined;
    }
  }

  private updateGuidepostsShown(): void {
    if (this.canShowGuidepostsOnMap()) {
      for (const t of this.trails) t.mapTrackAnchors.showGuideposts = t.showGuideposts;
    } else {
      for (const t of this.trails) t.mapTrackAnchors.showGuideposts = false;
    }
  }

  public isShowingAllBreaks(): boolean {
    return this.trails.every(t => t.showBreaks);
  }

  public toggleShowAllBreaks(): void {
    const newValue = !this.isShowingAllBreaks();
    this.trails.forEach(t => t._showBreaks = newValue);
    this.updateElementsShown();
  }

  public toggleShowWaypointsOnMap(): void {
    this.showWaypointsOnMap = !this.showWaypointsOnMap;
    for (const t of this.trails) t.mapTrackAnchors.showWayPoints = this.showWaypointsOnMap ? t.mapTrack.color : undefined;
  }

  public isShowingAllGuideposts(): boolean {
    return this.trails.every(t => t.showGuideposts);
  }

  public toggleShowAllGuideposts(): void {
    const newValue = !this.isShowingAllGuideposts();
    this.trails.forEach(t => t._showGuideposts = newValue);
    this.updateElementsShown();
  }

  public isShowingAllIntersections(): boolean {
    return this.trails.every(t => t.showIntersections);
  }

  public toggleShowAllIntersections(): void {
    const newValue = !this.isShowingAllIntersections();
    this.trails.forEach(t => t._showIntersections = newValue);
    this.updateElementsShown();
  }

  public updatePhotos(photosWithPosition: {photos: Photo[], point: EarthPoint}[]): void {
    this.photosWithPosition = photosWithPosition;
    let changed = false;
    for (const t of this.trails) {
      changed ||= t.updatePhotos(photosWithPosition);
    }
    if (changed) this.changes$.next(true);
  }

  public canShowBreaksOnMap(): boolean {
    return this.trails.some(t => t.hasBreaks) && !this.showBreaksOnMapLocked;
  }

  public canShowGuidepostsOnMap(): boolean {
    return this.trails.some(t => t.hasGuideposts) && !this.showBreaksOnMapLocked;
  }

  public canShowWaypointsOnMap(): boolean {
    return this.trails.some(
      t => t.wayPoints.some(wp => {
        const twp = WayPointFromTrack.from(wp.waypoint);
        return twp && !twp.isDeparture && !twp.isArrival;
      })
    );
  }

  private wayPointsUpdated(): void {
    this.changes$.next(true);
  }

  _highlightedWayPoint?: TrackWayPoint;
  private _highlightedWayPointFromClick = false;

  public get highlightedWayPoint() { return this._highlightedWayPoint; }
  public get highlightedWayPointFromClick() { return this._highlightedWayPointFromClick; }

  highlightWayPoint(wp: TrackWayPoint, click: boolean): void {
    const trail = this.trails.find(t => t.wayPoints.some(w => w.waypoint === wp));
    if (click) this.waypointClick(wp, trail);

    if (this._highlightedWayPoint === wp) {
      if (click) {
        if (this._highlightedWayPointFromClick) {
          this.unhighlightWayPoint(this._highlightedWayPoint, true);
        } else {
          this._highlightedWayPointFromClick = true;
        }
      }
      return;
    }
    if (!click && this._highlightedWayPointFromClick) return;
    if (this._highlightedWayPoint) {
      this.unhighlightWayPoint(this._highlightedWayPoint, true);
    }
    this._highlightedWayPoint = wp;
    this._highlightedWayPointFromClick = click;
    if (trail) trail.mapTrackAnchors.highlightWayPoint(wp);
  }

  private waypointClick(wp: TrackWayPoint, trail: TrailWaypoints | undefined): void {
    const twp = WayPointFromTrack.from(wp);
    if (trail && twp) {
      const pathPoint = twp.getPoint();
      const current = this.selection.selectedWayPoint$.value;
      if (pathPoint && samePositionRound(pathPoint.pos, twp.wayPoint.point.pos)) {
        this.selection.selectPoint([new PointReference(trail.track, twp.nearestTrackPoint!.segmentIndex, twp.nearestTrackPoint!.pointIndex)]);
      }
      if (current === twp.wayPoint)
        this.selection.selectedWayPoint$.next(undefined);
      else
        this.selection.selectedWayPoint$.next(twp.wayPoint);
    } else {
      this.selection.selectedWayPoint$.next(undefined);
      if (wp.elements.length === 1) {
        const e = wp.elements[0]!;
        if (e instanceof OsmWayIntersection) {
          if (e.nearestTrackPoint) {
            this.selection.selectPoint([new PointReference(trail!.track, e.nearestTrackPoint.segmentIndex, e.nearestTrackPoint.pointIndex)]);
          }
        }
      }
    }
  }

  unhighlightWayPoint(wp: TrackWayPoint, force: boolean): boolean {
    if (this._highlightedWayPoint === wp && (force || !this._highlightedWayPointFromClick)) {
      this._highlightedWayPoint = undefined;
      this._highlightedWayPointFromClick = false;
      if (this.selection.selectedWayPoint$.value === WayPointFromTrack.from(wp)?.wayPoint)
        this.selection.selectedWayPoint$.next(undefined);
      const trail = this.trails.find(t => t.wayPoints.some(w => w.waypoint === wp));
      if (trail) trail.mapTrackAnchors.unhighlightWayPoint(wp);
      if (trail && wp.elements.length === 1) {
        const e = wp.elements[0]!;
        if (e instanceof OsmWayIntersection) {
          if (e.nearestTrackPoint) {
            if (this.selection.isSinglePoint()) {
              const ref = this.selection.getSinglePointOf(trail.track);
              if (ref?.segmentIndex === e.nearestTrackPoint.segmentIndex && ref.pointIndex === e.nearestTrackPoint.pointIndex) {
                this.selection.cancelSelection();
              }
            }
          }
        }
      }
      return true;
    }
    return false;
  }

}

export class TrailWaypoints {

  wayPoints: WayPointWithPhotos[] = [];
  wayPointDepartureAndArrival?: WayPointWithPhotos;
  wayPointsImages: (string | undefined)[] = [];
  intersectionsImages: (SVGSVGElement | undefined)[] = [];
  hasBreaks = false;
  _showBreaks = false;
  hasGuideposts = false;
  _showGuideposts = false;
  hasIntersections = false;
  _showIntersections = false;

  public get showBreaks() { return this._showBreaks; }
  public set showBreaks(value: boolean) {
    if (value === this._showBreaks || this.trails.showBreaksOnMapLocked) return;
    this._showBreaks = value;
    this.trails.updateElementsShown();
  }

  public get showGuideposts() { return this._showGuideposts; }
  public set showGuideposts(value: boolean) {
    if (value === this._showGuideposts || this.trails.showBreaksOnMapLocked) return;
    this._showGuideposts = value;
    this.trails.updateElementsShown();
  }

  public get showIntersections() { return this._showIntersections; }
  public set showIntersections(value: boolean) {
    if (value === this._showIntersections || this.trails.showBreaksOnMapLocked) return;
    this._showIntersections = value;
    this.trails.updateElementsShown();
  }

  public isShown(wp: WayPointWithPhotos) {
    if (WayPointFromTrack.from(wp.waypoint)) return true;
    if (this._showBreaks && BreakPoint.from(wp.waypoint)) return true;
    if (this._showGuideposts && GuidepostWayPoint.from(wp.waypoint)) return true;
    if (this._showIntersections && OsmWayIntersection.from(wp.waypoint)) return true;
    return false;
  }

  private currentPhotos: {photos: Photo[], point: EarthPoint}[];

  constructor(
    private readonly trails: TrailsWaypoints,
    trail: Trail,
    track: Track,
    public recording: boolean,
    public mapTrack: MapTrackPath,
    public mapTrackAnchors: MapTrackAnchors,
    readonly initialPhotos: {photos: Photo[], point: EarthPoint}[],
    readonly onUpdated: () => void,
  ) {
    this.currentPhotos = initialPhotos;
    this.trail = trail;
    this.track = track;
  }

  private _trail!: Trail;
  private _track!: Track;
  private _trackSubscription?: Subscription;

  public get trail() { return this._trail; }
  public set trail(value: Trail) {
    if (value === this._trail) return;
    this._trail = value;
  }

  public get track() { return this._track; }
  public set track(value: Track) {
    if (value === this._track) return;
    this._track = value;
    this._trackSubscription?.unsubscribe();
    this._trackSubscription = this.trails.i18n.langLoaded$.pipe(switchMap(() =>value.computed.wayPoints$)).subscribe(
      wayPoints => {
        const previousHighlighted = this.trails.highlightedWayPoint;
        const previousHighlightedIndex = previousHighlighted ? this.wayPoints.findIndex(w => w.waypoint === this.trails.highlightedWayPoint) : -1;
        if (previousHighlightedIndex >= 0) this.trails.unhighlightWayPoint(previousHighlighted!, true);
        this.wayPoints = wayPoints.map(wp => new WayPointWithPhotos(wp, this.getPhotos(this.currentPhotos, wp.position)));
        this.hasBreaks = this.wayPoints.some(wp => !!wp.breakPoint);
        this.hasGuideposts = this.wayPoints.some(wp => !!wp.guidepost);
        this.hasIntersections = this.wayPoints.some(wp => !!wp.intersection);
        this.wayPointDepartureAndArrival = this.wayPoints.find(wp => wp.trackWayPoint?.isDepartureAndArrival());
        this.wayPointsImages = this.wayPoints.map(wp => {
          if (wp.trackWayPoint?.isDeparture)
            return createMapAnchorDataUrl(anchorDepartureBorderColor, this.trails.i18n.texts.way_points.D, anchorDepartureTextColor, anchorDepartureFillColor);
          if (wp.trackWayPoint?.isArrival && (!this.recording || wp.trackWayPoint?.isComputedOnly))
            return createMapAnchorDataUrl(anchorArrivalBorderColor, this.trails.i18n.texts.way_points.A, anchorArrivalTextColor, anchorArrivalFillColor);
          if (wp.trackWayPoint)
            return createMapAnchorDataUrl(anchorBorderColor, '' + wp.trackWayPoint.index, anchorTextColor, anchorFillColor);
          if (wp.breakPoint)
            return createMapAnchorDataUrl(anchorBreakBorderColor, MapTrackAnchors.breakPointText(wp.breakPoint), anchorBreakTextColor, anchorBreakFillColor);
          return undefined;
        });
        if (this.wayPointDepartureAndArrival)
          this.wayPointsImages.push(createMapAnchorDataUrl(anchorArrivalBorderColor, this.trails.i18n.texts.way_points.A, anchorArrivalTextColor, anchorArrivalFillColor));
        this.intersectionsImages = this.wayPoints.map(wp => wp.intersection?.toSvg(PRIMARY_TRACK_COLOR))
        this.onUpdated();
      }
    );
  }

  public updatePhotos(photosWithPosition: {photos: Photo[], point: EarthPoint}[]): boolean {
    this.currentPhotos = photosWithPosition;
    let changed = false;
    for (const w of this.wayPoints) {
      const newPhotos = this.getPhotos(photosWithPosition, w.waypoint.position);
      if (!Arrays.sameContent(w.photos, newPhotos)) {
        w.photos = newPhotos;
        changed = true;
      }
    }
    return changed;
  }

  private getPhotos(photosWithPosition: {photos: Photo[], point: EarthPoint}[], pos: EarthPoint): Photo[] {
    const result: Photo[] = [];
    for (const p of photosWithPosition) {
      if (distance(pos, p.point) <= 25)
        result.push(...p.photos);
    }
    return result;
  }

  public getNextVisible(wp: WayPointWithPhotos): WayPointWithPhotos | undefined {
    let index = this.wayPoints.indexOf(wp);
    if (index < 0) return undefined;
    for (index = index + 1; index < this.wayPoints.length && !this.isShown(this.wayPoints[index]); ++index);
    return this.wayPoints.at(index);
  }

  destroy(): void {
    this._trackSubscription?.unsubscribe();
  }

}

export class WayPointWithPhotos {
  constructor(
    public readonly waypoint: TrackWayPoint,
    public photos: Photo[],
  ) {
    this.trackWayPoint = WayPointFromTrack.from(waypoint);
    this.breakPoint = BreakPoint.from(waypoint);
    this.guidepost = GuidepostWayPoint.from(waypoint);
    this.intersection = OsmWayIntersection.from(waypoint);
  }

  public readonly trackWayPoint: WayPointFromTrack | undefined;
  public readonly breakPoint: BreakPoint | undefined;
  public readonly guidepost: GuidepostWayPoint | undefined;
  public readonly intersection: OsmWayIntersection | undefined;
}
