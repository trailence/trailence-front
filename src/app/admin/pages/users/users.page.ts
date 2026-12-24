import { Component, ChangeDetectionStrategy } from '@angular/core';
import { HttpService } from '@trailence/services/http/http.service';
import { environment } from '@env/environment';
import { TableComponent } from '../../components/table/table.component';
import { PageRequest } from '../../components/paginator/page-request';
import { PageResult } from '../../components/paginator/page-result';
import { HorizontalAlignment, TableColumn, TableSettings } from '../../components/table/table-settings';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { UserDto } from '../../model/user';
import { ModalController } from '@ionic/angular/modal-controller';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { StringUtils } from '@trailence/utils/string-utils';

@Component({
  selector: 'app-admin-users-page',
  templateUrl: './users.page.html',
  styleUrl: './users.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    TableComponent,
    IonSegment, IonSegmentButton,
  ]
})
export class AdminUsersPage {

  constructor(
    private readonly http: HttpService,
    public readonly i18n: I18nService,
    private readonly modalController: ModalController,
  ) {}

  tableSettingsGeneral = new TableSettings(
    [
      new TableColumn('admin.users.email').withSortableField('email'),
      new TableColumn('admin.users.createdAt').withSortableField('createdAt', v => this.i18n.timestampToDateTimeString(v)),
      new TableColumn('admin.users.password').withSortableField('complete', v => this.i18n.texts.buttons[v ? 'yes' : 'no']).hAlign(HorizontalAlignment.CENTER).smallTitle(40),
      new TableColumn('admin.users.administrator').withSortableField('admin', v => this.i18n.texts.buttons[v ? 'yes' : 'no']).hAlign(HorizontalAlignment.CENTER).smallTitle(45),
      new TableColumn('admin.users.invalidLoginAttempts').withSortableField('invalidLoginAttempts').hAlign(HorizontalAlignment.CENTER).smallTitle(80),
      new TableColumn('admin.users.lastLogin').withSortableField('lastLogin', v => this.i18n.timestampToDateTimeString(v)),
      new TableColumn('admin.users.minVersion').withSortableField('minAppVersion', StringUtils.versionCodeToVersionName).smallTitle(60),
      new TableColumn('admin.users.maxVersion').withSortableField('maxAppVersion', StringUtils.versionCodeToVersionName).smallTitle(60),
      new TableColumn('admin.users.buildTypes').withField('buildTypes'),
      new TableColumn('pages.preferences.language').withSortableField('lang', v => v ?? '').smallTitle(),
      new TableColumn('admin.users.roles').withField('roles'),
    ],
    (request: PageRequest) => this.http.get<PageResult<UserDto>>(environment.apiBaseUrl + '/admin/users/v1' + request.toQueryParams()),
    'admin.users.error'
  ).withDefaultSort('lastLogin', false);

  private readonly simpleQuotaFormatter = (used: number, max: number) => used + ' / ' + max;
  private readonly sizeQuotaFormatter = (used: number, max: number) => this.i18n.sizeToString(used) + ' / ' + this.i18n.sizeToString(max);
  private readonly quotaStyle = (used: number, max: number) => ({'color': (used / max) < 0.75 ? 'var(--ion-color-success)' : (used >= max ? 'var(--ion-color-danger)' : 'var(--ion-color-warning)')});

  tableSettingsQuotas = new TableSettings(
    [
      new TableColumn('admin.users.email').withSortableField('email'),
      new TableColumn('pages.myaccount.quotas.collections').smallTitle(80)
        .withSortableField('quotas.collectionsUsed', (used, user: UserDto) => this.simpleQuotaFormatter(user.quotas.collectionsUsed, user.quotas.collectionsMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.collectionsUsed, user.quotas.collectionsMax)),
      new TableColumn('pages.myaccount.quotas.trails').smallTitle(100)
        .withSortableField('quotas.trailsUsed', (used, user: UserDto) => this.simpleQuotaFormatter(user.quotas.trailsUsed, user.quotas.trailsMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.trailsUsed, user.quotas.trailsMax)),
      new TableColumn('admin.users.quota_tracks')
        .withSortableField('quotas.tracksUsed', (used, user: UserDto) => this.simpleQuotaFormatter(user.quotas.tracksUsed, user.quotas.tracksMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.tracksUsed, user.quotas.tracksMax)),
      new TableColumn('pages.myaccount.quotas.tracks-size').smallTitle(140)
        .withSortableField('quotas.tracksSizeUsed', (used, user: UserDto) => this.sizeQuotaFormatter(user.quotas.tracksSizeUsed, user.quotas.tracksSizeMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.tracksSizeUsed, user.quotas.tracksSizeMax)),
      new TableColumn('pages.myaccount.quotas.tags')
        .withSortableField('quotas.tagsUsed', (used, user: UserDto) => this.simpleQuotaFormatter(user.quotas.tagsUsed, user.quotas.tagsMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.tagsUsed, user.quotas.tagsMax)),
      new TableColumn('pages.myaccount.quotas.trail-tags').smallTitle(100)
        .withSortableField('quotas.trailTagsUsed', (used, user: UserDto) => this.simpleQuotaFormatter(user.quotas.trailTagsUsed, user.quotas.trailTagsMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.trailTagsUsed, user.quotas.trailTagsMax)),
      new TableColumn('pages.myaccount.quotas.photos')
        .withSortableField('quotas.photosUsed', (used, user: UserDto) => this.simpleQuotaFormatter(user.quotas.photosUsed, user.quotas.photosMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.photosUsed, user.quotas.photosMax)),
      new TableColumn('pages.myaccount.quotas.photos-size').smallTitle(140)
        .withSortableField('quotas.photosSizeUsed', (used, user: UserDto) => this.sizeQuotaFormatter(user.quotas.photosSizeUsed, user.quotas.photosSizeMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.photosSizeUsed, user.quotas.photosSizeMax)),
      new TableColumn('pages.myaccount.quotas.shares')
        .withSortableField('quotas.sharesUsed', (used, user: UserDto) => this.simpleQuotaFormatter(user.quotas.sharesUsed, user.quotas.sharesMax))
        .styleFromRowData((user: UserDto) => this.quotaStyle(user.quotas.sharesUsed, user.quotas.sharesMax)),
    ],
    (request: PageRequest) => this.http.get<PageResult<UserDto>>(environment.apiBaseUrl + '/admin/users/v1' + request.toQueryParams()),
    'admin.users.error'
  );

  tableSettingsCommunity = new TableSettings([
      new TableColumn('admin.users.email').withSortableField('email'),
      new TableColumn('admin.users.nb_publications').withSortableField('nbPublications'),
      new TableColumn('admin.users.nb_comments').withSortableField('nbComments'),
      new TableColumn('admin.users.nb_rates').withSortableField('nbRates'),
    ],
    (request: PageRequest) => this.http.get<PageResult<UserDto>>(environment.apiBaseUrl + '/admin/users/v1' + request.toQueryParams()),
    'admin.users.error'
  ).withDefaultSort('nbPublications', false);

  view = 'general';
  tableSettings = this.tableSettingsGeneral;

  displayUser(user: any): void {
    void import('./user/user.component')
    .then(m => this.modalController.create({
      component: m.UserComponent,
      componentProps: {
        user,
      }
    })).then(m => m.present());
  }

  setView(value: any): void {
    if (value === 'general') {
      this.view = 'general';
      this.tableSettings = this.tableSettingsGeneral;
    } else if (value === 'quotas') {
      this.view = 'quotas';
      this.tableSettings = this.tableSettingsQuotas;
    } else if (value === 'community') {
      this.view = 'community';
      this.tableSettings = this.tableSettingsCommunity;
    }
  }
}
