import { Component, Injector, ChangeDetectionStrategy } from '@angular/core';
import { AbstractComponent } from '@trailence/utils/component-utils';
import { StatsConfig } from './stats-config';
import { AuthService } from '@trailence/services/auth/auth.service';
import { StatsConfigComponent } from "./config/stats-config.component";
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { GraphComponent } from '../graph/graph.component';
import { GraphConfigSource, GraphProvider } from '../graph/graph-config';
import { GraphBuilder } from './graph-builder';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonAccordionGroup } from '@ionic/angular/ion-accordion-group';
import { IonAccordion } from '@ionic/angular/ion-accordion';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonItem } from '@ionic/angular/ion-item';

@Component({
  selector: 'app-stats',
  templateUrl: './stats.component.html',
  styleUrl: './stats.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonIcon, IonAccordionGroup, IonAccordion, IonItem, IonLabel,
    StatsConfigComponent,
    GraphComponent,
  ]
})
export class StatsComponent extends AbstractComponent<undefined> {

  config?: StatsConfig;
  resetChart = true;

  accordionValue: string | undefined = 'config';

  graphSource?: GraphConfigSource<StatsConfig>;
  graphProvider?: GraphProvider<StatsConfig>;

  constructor(
    injector: Injector,
    public readonly i18n: I18nService,
  ) {
    super(injector);
  }

  protected override getComponentState(): undefined { return undefined; }
  protected override onComponentStateChanged(): void {}

  protected override initComponent(): void {
    this.whenVisible.subscribe(
      this.injector.get(AuthService).userChanged$,
      auth => {
        if (auth) {
          this.config = StatsConfig.load(auth.email);
          this.graphSource = { source$: this.config.config$ };
          this.graphProvider = new GraphBuilder(this.injector);
        } else {
          this.config = undefined;
        }
      }
    );
    this.resize('config');
  }

  private _timeout?: any;
  resize(value: any): void {
    this.accordionValue = value ? 'config' : undefined;
    this.resetChart = true;
    if (this._timeout) clearTimeout(this._timeout);
    this._timeout = setTimeout(() => {
      this._timeout = undefined;
      this.resetChart = false;
    }, 500);
  }

}
