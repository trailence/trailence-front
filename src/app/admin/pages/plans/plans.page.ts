import { Component, ViewChild, ChangeDetectionStrategy, Injector } from '@angular/core';
import { TableComponent } from '../../components/table/table.component';
import { TableColumn, TableSettings } from '../../components/table/table-settings';
import { PageRequest } from '../../components/paginator/page-request';
import { PageResult } from '../../components/paginator/page-result';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { PlanDto } from '../../model/plan';
import { IonButton } from '@ionic/angular/ion-button';
import { I18nService } from '@trailence/services/i18n/i18n.service';

@Component({
  templateUrl: './plans.page.html',
  styleUrl: './plans.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    TableComponent,
    IonButton
  ],
})
export class AdminPlansPage {

  @ViewChild(TableComponent) table?: TableComponent;

  constructor(
    private readonly http: HttpService,
    public readonly i18n: I18nService,
    private readonly injector: Injector,
  ) {}

  tableSettings = new TableSettings(
    [
      new TableColumn('admin.plans.plan').withSortableField('name'),
      new TableColumn('pages.myaccount.quotas.collections').withSortableField('collections'),
      new TableColumn('pages.myaccount.quotas.trails').withSortableField('trails'),
      new TableColumn('admin.users.quota_tracks').withSortableField('tracks'),
      new TableColumn('pages.myaccount.quotas.tracks-size').withSortableField('tracksSize'),
      new TableColumn('pages.myaccount.quotas.tags').withSortableField('tags'),
      new TableColumn('pages.myaccount.quotas.trail-tags').withSortableField('trailTags'),
      new TableColumn('pages.myaccount.quotas.photos').withSortableField('photos'),
      new TableColumn('pages.myaccount.quotas.photos-size').withSortableField('photosSize'),
      new TableColumn('pages.myaccount.quotas.shares').withSortableField('shares'),
      new TableColumn('admin.plans.subscriptions').withSortableField('subscriptionsCount'),
      new TableColumn('admin.plans.activeSubscriptions').withSortableField('activeSubscriptionsCount'),
    ],
    (request: PageRequest) => this.http.get<PageResult<PlanDto>>(environment.apiBaseUrl + '/admin/plans/v1' + request.toQueryParams()),
    'admin.plans.error'
  );

  async newPlan() {
    const modules = await Promise.all([
      import('./plan-form/plan-form.component'),
      import('@ionic/angular/modal-controller'),
    ]);
    const modal = await this.injector.get(modules[1].ModalController).create({
      component: modules[0].PlanFormComponent
    });
    await modal.present();
    void modal.onDidDismiss().then(event => {
      if (event.role === 'save') this.table?.refreshData();
    });
  }

  async openPlan(plan: PlanDto) {
    const modules = await Promise.all([
      import('./plan-form/plan-form.component'),
      import('@ionic/angular/modal-controller'),
    ]);
    const modal = await this.injector.get(modules[1].ModalController).create({
      component: modules[0].PlanFormComponent,
      componentProps: {
        plan
      }
    });
    await modal.present();
    void modal.onDidDismiss().then(event => {
      if (event.role === 'save') this.table?.refreshData();
    });
  }
}
