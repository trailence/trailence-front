import { TrackEditTool, TrackEditToolContext } from '../../tool.interface';
import { SlopeThresholdModal } from './slope-threshold-modal';
import { applyElevationThresholdToTrack } from '@trailence/services/track-edition/elevation/elevation-threshold';
import { of } from 'rxjs';

export class SlopeThreshold implements TrackEditTool {

  readonly icon = undefined;
  labelKey(ctx: TrackEditToolContext): string { return 'slope_threshold.button_label'; }

  isAvailable(ctx: TrackEditToolContext): boolean {
    return !ctx.selection.hasSelection() || ctx.selection.isRange();
  }

  execute(ctx: TrackEditToolContext): void {
    void import('@ionic/angular/modal-controller')
    .then(m => ctx.injector.get(m.ModalController).create({
      component: SlopeThresholdModal,
      cssClass: 'small-modal',
    }))
    .then(m => {
      void m.onDidDismiss().then(event => { // NOSONAR
        if (event.data) {
          ctx.modifySelectedRange(track => {
            applyElevationThresholdToTrack(track, event.data.threshold, event.data.maxDistance);
            return of(true);
          }, true, false).subscribe();
        }
      });
      void m.present();
    });
  }

}
