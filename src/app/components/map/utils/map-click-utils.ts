import { PointReference } from '@trailence/model/point-reference';
import { MapTrackPath } from '../elements/map-track-path';
import { MapPointerEvent } from '../map-events';
import { MapSimplifiedTracksPath, TrailAndSimplifiedTrack } from '../elements/map-simplified-tracks-path';
import { bboxPadRatio, distance, EarthBBox, EarthPoint, isPointInBBox } from '@trailence/utils/latlng';
import { TrackPointReference } from '@trailence/utils/track-computed-data/types';
import { distance2d } from '@trailence/utils/geometry-utils';

export class MapClickUtils {

  public static findMatchingTracks(event: MapPointerEvent, tracks: MapTrackPath[], maxPixels: number = 15): {point: PointReference, d: number}[] {
    return this.findMatching(
      event,
      tracks,
      mapTrack => mapTrack.track.metadata.bounds,
      (mapTrack, callback) => mapTrack.track.forEachPointReference((point, ref) => callback(new PointReference(mapTrack.track, ref.segmentIndex, ref.pointIndex), point.pos)),
      maxPixels,
    );
  }

  public static findMatchingSimplifiedTracks(event: MapPointerEvent, tracks: MapSimplifiedTracksPath[], maxPixels: number = 15): {point: {track: TrailAndSimplifiedTrack, index: number}, d: number}[] {
    return this.findMatching(
      event,
      tracks.flatMap(mapElement => mapElement.tracks.map(trailAndTrack => ({mapElement, trailAndTrack}))),
      t => t.mapElement.getSimplifiedTrackBounds(t.trailAndTrack.track),
      (t, callback) => t.trailAndTrack.track.points.forEach((point, index) => callback({track: t.trailAndTrack, index}, point)),
      maxPixels,
    );
  }

  private static findMatching<T, R>(
    event: MapPointerEvent,
    tracks: T[],
    getBounds: (track: T) => EarthBBox | undefined,
    forEachPoint: (track: T, callback: (point: R, pos: EarthPoint) => void) => void,
    maxPixels: number
  ): {point: R, d: number}[] {
    const points: {point: R, d: number}[] = [];
    for (const track of tracks) {
      const bounds = getBounds(track);
      if (!bounds) continue;
      if (!isPointInBBox(event.geographicPoint, bboxPadRatio(bounds, 1))) continue;
      let bestPoint: {point: R, d: number} | undefined;
      forEachPoint(track, (r, pos) => {
        const pixel = event.renderer.projectToViewport(pos);
        const distancePixel = distance2d(event.viewportPoint, pixel);
        if (distancePixel > maxPixels) return;
        const distanceMeters = distance(event.geographicPoint, pos);
        if (!bestPoint || distanceMeters < bestPoint.d) bestPoint = {point: r, d: distanceMeters};
      });
      if (bestPoint) points.push(bestPoint);
    }
    return points;
  }

}
