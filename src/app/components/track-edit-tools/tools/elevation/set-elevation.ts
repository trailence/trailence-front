import { of } from 'rxjs';
import { TrackEditTool, TrackEditToolContext } from '../tool.interface';
import { I18nService } from '@trailence/services/i18n/i18n.service';

export class SetElevationOnRangeWithStartTool implements TrackEditTool {

  labelKey(ctx: TrackEditToolContext): string {
    return 'set_elevation_on_range.with_start';
  }

  isAvailable(ctx: TrackEditToolContext): boolean {
    return ctx.selection.isRange();
  }

  execute(ctx: TrackEditToolContext): void {
    ctx.modifySelectedRange(track => {
      const elevation = track.departurePoint?.ele;
      if (elevation !== undefined)
        track.forEachPoint(p => {
          p.ele = elevation;
          return undefined;
        });
      return of(true);
    }, true, false).subscribe();
  }

}

export class SetElevationOnRangeWithEndTool implements TrackEditTool {

  labelKey(ctx: TrackEditToolContext): string {
    return 'set_elevation_on_range.with_end';
  }

  isAvailable(ctx: TrackEditToolContext): boolean {
    return ctx.selection.isRange();
  }

  execute(ctx: TrackEditToolContext): void {
    ctx.modifySelectedRange(track => {
      const elevation = track.arrivalPoint?.ele;
      if (elevation !== undefined)
        track.forEachPoint(p => {
          p.ele = elevation;
          return undefined;
        });
      return of(true);
    }, true, false).subscribe();
  }

}

export class SetElevationOnRangeSmoothTool implements TrackEditTool {

  labelKey(ctx: TrackEditToolContext): string {
    return 'set_elevation_on_range.smoothing';
  }

  isAvailable(ctx: TrackEditToolContext): boolean {
    return ctx.selection.isRange();
  }

  execute(ctx: TrackEditToolContext): void {
    ctx.modifySelectedRange(track => {
      const start = track.departurePoint?.ele;
      const end = track.arrivalPoint?.ele;
      if (start === undefined || end === undefined) return of(true);
      let nb = 0;
      for (const segment of track.segments)
        nb += segment.points.length;
      nb -= 2;
      if (nb > 0) {
        let index = 0;
        for (const segment of track.segments)
          for (const point of segment.points) {
            if (index > 0 && index <= nb) {
              const elevation = start + ((end - start) / nb) * index;
              point.ele = elevation;
            }
            index++;
          }
      }
      return of(true);
    }, true, false).subscribe();
  }
}

export class SetElevationOnRangeManualValueTool implements TrackEditTool {

  labelKey(ctx: TrackEditToolContext): string {
    return 'set_elevation_on_range.manual_value';
  }

  isAvailable(ctx: TrackEditToolContext): boolean {
    return ctx.selection.isRange();
  }

  execute(ctx: TrackEditToolContext): void {
    const i18n = ctx.injector.get(I18nService);
    void import('@ionic/angular/alert-controller')
    .then(m =>ctx.injector.get(m.AlertController).create({
      header: i18n.texts.track_edit_tools.categories.set_elevation_on_range,
      inputs: [
        {
          type: 'number',
          attributes: {
            step: 'any'
          }
        }
      ],
      buttons: [
        {
          text: i18n.texts.buttons.apply,
          role: 'ok'
        },
        {
          text: i18n.texts.buttons.cancel,
          role: 'cancel'
        }
      ]
    }))
    .then(alert => {
      void alert.onDidDismiss().then(result => { // NOSONAR
        if (result.role === 'ok') {
          const elevation = Number.parseFloat(result.data?.values[0]);
          if (!Number.isNaN(elevation)) {
            ctx.modifySelectedRange(track => {
              track.forEachPoint(p => {
                p.ele = elevation;
                return undefined;
              });
              return of(true);
            }, true, true).subscribe();
          }
        }
      });
      void alert.present();
    });
  }

}

export class SetElevationOnRangeManualDiffTool implements TrackEditTool {

  labelKey(ctx: TrackEditToolContext): string {
    return 'set_elevation_on_range.manual_diff';
  }

  isAvailable(ctx: TrackEditToolContext): boolean {
    return ctx.selection.isRange();
  }

  execute(ctx: TrackEditToolContext): void {
    const i18n = ctx.injector.get(I18nService);
    void import('@ionic/angular/alert-controller')
    .then(m =>ctx.injector.get(m.AlertController).create({
      header: i18n.texts.track_edit_tools.categories.set_elevation_on_range,
      inputs: [
        {
          type: 'number',
          attributes: {
            step: 'any'
          }
        }
      ],
      buttons: [
        {
          text: i18n.texts.buttons.apply,
          role: 'ok'
        },
        {
          text: i18n.texts.buttons.cancel,
          role: 'cancel'
        }
      ]
    }))
    .then(alert => {
      alert.onDidDismiss().then(result => { // NOSONAR
        if (result.role === 'ok') {
          const elevation = Number.parseFloat(result.data?.values[0]);
          if (!Number.isNaN(elevation)) {
            ctx.modifySelectedRange(track => {
              track.forEachPoint(p => {
                p.ele = (p.ele ?? 0) + elevation;
                return undefined;
              });
              return of(true);
            }, true, true).subscribe();
          }
        }
      });
      void alert.present();
    });
  }

}
