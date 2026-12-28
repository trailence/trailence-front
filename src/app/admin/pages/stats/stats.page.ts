import { Component, Injector, ChangeDetectionStrategy } from '@angular/core';
import { GraphConfigSource, GraphProvider } from '@trailence/components/graph/graph-config';
import { AdminStatsAggregation, AdminStatsConfig, AdminStatsChronoType, AdminStatsNumbersType } from './config/admin-stats-config';
import { BehaviorSubject } from 'rxjs';
import { AbstractPage } from '@trailence/utils/component-utils';
import { AdminStatsBuilder } from './config/admin-stats-builder';
import { GraphComponent } from '@trailence/components/graph/graph.component';
import { IonRadioGroup } from '@ionic/angular/ion-radio-group';
import { IonRadio } from '@ionic/angular/ion-radio';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { CollapsableSectionComponent } from '@trailence/components/collapsable-section/collapsable-section.component';

@Component({
  templateUrl: './stats.page.html',
  styleUrl: './stats.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonRadioGroup, IonRadio, IonSegment, IonSegmentButton,
    GraphComponent,
    CollapsableSectionComponent,
  ]
})
export class AdminStatsPage extends AbstractPage<undefined> {

  segment: 'chrono' | 'nb' = 'chrono';

  config$ = new BehaviorSubject<AdminStatsConfig>({
    type: AdminStatsChronoType.NB_USERS,
    aggregation: AdminStatsAggregation.DAY,
  });

  graphSource: GraphConfigSource<AdminStatsConfig> = { source$: this.config$ };
  graphProvider: GraphProvider<AdminStatsConfig>;

  chronoTypes = Object.values(AdminStatsChronoType);
  nbTypes = Object.values(AdminStatsNumbersType);
  aggregations = Object.values(AdminStatsAggregation);

  constructor(
    injector: Injector,
    public readonly i18n: I18nService,
  ) {
    super(injector);
    this.graphProvider = new AdminStatsBuilder(injector);
  }

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

  setType(type: any): void {
    if (!this.chronoTypes.includes(type) && !this.nbTypes.includes(type)) return;
    this.config$.next({...this.config$.value, type});
  }

  setAggregation(aggregation: any): void {
    if (!this.aggregations.includes(aggregation)) return;
    this.config$.next({...this.config$.value, aggregation});
  }

  setSegment(segment: any): void {
    switch (segment) {
      case 'chrono': this.setType(AdminStatsChronoType.NB_USERS); break;
      case 'nb': this.setType(AdminStatsNumbersType.LANGUAGES); break;
      default: return;
    }
    this.segment = segment;
  }

  refresh(): void {
    this.config$.next({...this.config$.value});
  }

}
