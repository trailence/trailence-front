import { TrackEditTool, TrackEditToolContext } from '../../tool.interface';
import { MenuItem } from '@trailence/components/menus/menu-item';
import { AddPoints, TrackHistory } from '@trailence/utils/track-add-points/add-points';
import { of } from 'rxjs';

export class AddPointsTool implements TrackEditTool {

  labelKey(ctx: TrackEditToolContext): string {
    const track = ctx.currentTrack$.value;
    if (!track) return '';
    const sel = ctx.selection.getSinglePointOf(track);
    if (!sel) return 'add_points.at_end';
    if (sel.pointIndex === 0 || sel.pointIndex === track.segments[sel.segmentIndex].points.length - 1) return 'add_points.at_segment';
    return '';
  }

  isAvailable(ctx: TrackEditToolContext): boolean {
    const track = ctx.currentTrack$.value;
    if (!track) return false;
    const sel = ctx.selection.getSinglePointOf(track);
    if (!sel) return true;
    return sel.pointIndex === 0 || sel.pointIndex === track.segments[sel.segmentIndex].points.length - 1;
  }

  execute(ctx: TrackEditToolContext): void {
    const track = ctx.currentTrack$.value;
    if (!track) return;
    const sel = ctx.selection.getSinglePointOf(track);
    const isForward = sel?.pointIndex !== 0;
    ctx.selection.cancelSelection();
    ctx.startInteractiveTool(
      true,
      (map, track, onChanged, close) => {
        const point = sel ? track.getPoint({segmentIndex: sel.segmentIndex, pointIndex: sel.pointIndex}) : track.arrivalPoint!;
        const lastPoint: TrackHistory = {
          nbPoints: 1,
          latest: {
            free: true,
            pos: point.pos,
          }
        };
        const addPoints = new AddPoints(
          ctx.injector, map, track, [lastPoint], false, sel ? sel.segmentIndex : track.segments.length - 1, isForward,
          () => ctx.refreshTools(),
          () => {
            onChanged();
          },
          () => {}
        );
        return {
          toolbar: () => [
            ...addPoints.toolbar,
            new MenuItem(),
            new MenuItem()
              .setI18nLabel('track_edit_tools.stop_interactive')
              .setIcon('stop')
              .setAction(() => {
                addPoints.stop();
                close();
              }),
          ],
          mapElements$: of(addPoints.waysMapElements),
        };
      },
    );
  }

}
