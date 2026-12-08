import { filter, of, take } from 'rxjs';
import { TrackEditTool, TrackEditToolContext } from '../tool.interface';
import { TrackUtils } from '@trailence/utils/track-utils';
import { MenuItem } from '@trailence/components/menus/menu-item';
import { PointReference } from '@trailence/model/point-reference';

export class MoveWayPointTool implements TrackEditTool {

  readonly icon = 'move';
  labelKey(ctx: TrackEditToolContext) {
    return 'way_points.move_waypoint';
  }

  isAvailable(ctx: TrackEditToolContext): boolean {
    const currentTrack = ctx.currentTrack$.value;
    if (!currentTrack) return false;
    const wayPoint = ctx.selection.selectedWayPoint$.value;
    if (wayPoint) return true;
    const point = ctx.selection.getSinglePointOf(currentTrack);
    if (!point) return false;
    return TrackUtils.getWayPointAt(currentTrack, point.point.pos) !== undefined ||
      (point.segmentIndex === 0 && point.pointIndex === 0) ||
      (point.segmentIndex === currentTrack.segments.length - 1 && point.pointIndex === currentTrack.segments[point.segmentIndex].points.length - 1);
  }

  execute(ctx: TrackEditToolContext) {
    const currentTrack = ctx.currentTrack$.value;
    if (!currentTrack) return;
    const point = ctx.selection.getSinglePointOf(currentTrack);
    const wayPoint = ctx.selection.selectedWayPoint$.value;
    if (!point && !wayPoint) return;
    ctx.selection.cancelSelection();
    ctx.startInteractiveTool(
      true,
      (map, track, onChanged, close) => {
        const selectionSubscription = ctx.selection.selection$.pipe(
          filter(s => !!s && s.length > 0 && s[0] instanceof PointReference),
          take(1),
        ).subscribe(s => {
          const sel = s as PointReference[];
          const newPos = sel.find(p => p.track === track) ?? sel[0];
          const wp = wayPoint ? track.wayPoints[currentTrack.wayPoints.indexOf(wayPoint)] : TrackUtils.getWayPointAt(track, point!.point.pos);
          if (wp) {
            wp.point.pos = {...newPos.point.pos};
            wp.point.ele = newPos.point.ele;
            wp.point.time = newPos.point.time;
            TrackUtils.putWayPointAtIndexForFirstExactPosition(track, wp);
          }
          close();
        });
        return {
          toolbar: () => [
            new MenuItem().setI18nLabel('track_edit_tools.tools.way_points.select_new_position').setSectionTitle(true),
            new MenuItem()
              .setI18nLabel('buttons.cancel')
              .setIcon('cross')
              .setAction(() => {
                selectionSubscription.unsubscribe();
                close();
              }),
          ],
          mapElements$: of([]),
        }
      },
    );
  }

}
