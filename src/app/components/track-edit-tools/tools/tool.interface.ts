import { Injector, Type } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { Track } from '@trailence/model/track';
import { TrackEditToolComponent } from './track-edit-tools-stack';
import { Trail } from '@trailence/model/trail';
import { TrailSelection } from '../../trail/trail-selection';
import { MapComponent } from '../../map/map.component';
import { MenuItem } from '../../menus/menu-item';
import { AnyMapElement } from '@trailence/components/map/map-element';

export interface TrackEditTool {

  readonly icon?: string;
  labelKey(ctx: TrackEditToolContext): string;
  readonly backgroundColor?: string;
  readonly textColor?: string;

  isAvailable(ctx: TrackEditToolContext): boolean;

  execute(ctx: TrackEditToolContext): void;

}

export interface TrackEditToolContext {

  readonly injector: Injector;
  readonly selection: TrailSelection;
  readonly trail: Trail;

  readonly currentTrack$: BehaviorSubject<Track | undefined>;

  modifyTrack(trackModifier: (track: Track) => Observable<any>, mayNotChange: boolean, doNotNotifyIfNotChange: boolean): Observable<any>;
  modifySelectedRange(trackModifier: (track: Track) => Observable<any>, mayNotChange: boolean, doNotNotifyIfNotChange: boolean): Observable<any>;
  setTrack(trackGenerator: (track: Track) => Observable<Track | undefined>): Observable<Track | undefined>;
  setBaseTrack(track: Track): void;
  isBaseTrackShown(): boolean;
  setShowBaseTrack(show: boolean): void;
  hasModifications(): boolean;

  appendTool<T>(component: TrackEditToolComponent<T>): void;
  insertTool<T>(component: TrackEditToolComponent<T>): void;
  removeTool(component: Type<any>): void;
  getTool<T>(component: Type<T>): T | undefined;
  refreshTools(): void;

  /** An interactive tool is a tool interacting with the user and replacing the toolbar with its own. */
  startInteractiveTool(
    modifyTrack: boolean,
    start: (map: MapComponent, track: Track, onChanged: () => void, close: () => void) => InteractiveToolContext,
  ): void;

}

export interface InteractiveToolContext {

  toolbar: () => MenuItem[];
  mapElements$: Observable<AnyMapElement[]>;

}
