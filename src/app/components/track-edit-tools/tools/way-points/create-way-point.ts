import { Observable } from 'rxjs';
import { TrackEditTool, TrackEditToolContext } from '../tool.interface';
import { TrackUtils } from '@trailence/utils/track-utils';
import { WayPoint } from '@trailence/model/way-point';

export class CreateWayPointTool implements TrackEditTool {

  readonly icon = 'add';
  labelKey(ctx: TrackEditToolContext) {
    return 'way_points.create_waypoint';
  }
  readonly textColor = 'success';

  isAvailable(ctx: TrackEditToolContext): boolean {
    const currentTrack = ctx.currentTrack$.value;
    if (!currentTrack) return false;
    const point = ctx.selection.getSinglePointOf(currentTrack);
    if (!point) return false;
    if (ctx.selection.selectedWayPoint$.value) return false;
    if (point.segmentIndex === 0 && point.pointIndex === 0) return false;
    if (point.segmentIndex === currentTrack.segments.length -1 && point.pointIndex === currentTrack.segments[point.segmentIndex].points.length - 1) return false;
    return TrackUtils.getWayPointAt(ctx.currentTrack$.value, point.point.pos) === undefined;
  }

  execute(ctx: TrackEditToolContext) {
    const currentTrack = ctx.currentTrack$.value;
    if (!currentTrack) return;
    const point = ctx.selection.getSinglePointOf(currentTrack);
    if (!point) return;
    ctx.modifyTrack(track => {
      const wp = new WayPoint(point.point, '', '');
      return new Observable<boolean>(subscriber => {
        void Promise.all([
          import('./way-point-edit/way-point-edit.component'),
          import('@ionic/angular/modal-controller'),
        ]).then(modules => ctx.injector.get(modules[1].ModalController).create({
          component: modules[0].WayPointEditModal,
          componentProps: {
            wayPoint: wp,
            isNew: true,
          }
        }))
        .then(modal => {
          void modal.onDidDismiss().then(result => { // NOSONAR
            if (result.role === 'ok') {
              track.appendWayPoint(wp);
              TrackUtils.putWayPointAtIndexForFirstExactPosition(track, wp);
            }
            subscriber.complete();
          });
          void modal.present();
        });
      });
    }, true, true).subscribe(() => ctx.refreshTools());
  }

}
