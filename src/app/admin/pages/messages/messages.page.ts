import { Component, ViewChild, ChangeDetectionStrategy, Injector } from '@angular/core';
import { MessagesService } from '../../services/messages.service';
import { TableColumn, TableSettings } from '../../components/table/table-settings';
import { PageRequest } from '../../components/paginator/page-request';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { TableComponent } from '../../components/table/table.component';
import { ContactMessageDto } from '../../model/contact-message';
import { IonButton } from '@ionic/angular/ion-button';
import { ErrorService } from '@trailence/services/progress/error.service';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('admin/messages.page');

@Component({
  templateUrl: './messages.page.html',
  styleUrl: './messages.page.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    TableComponent,
    IonButton,
  ]
})
export class AdminMessagesPage {

  @ViewChild(TableComponent) table?: TableComponent;

  constructor(
    public readonly i18n: I18nService,
    private readonly messagesService: MessagesService,
    private readonly errorService: ErrorService,
    private readonly injector: Injector,
  ) {}

  styleProvider = (message: ContactMessageDto) => ({
    'font-weight': message.read ? 'normal' : 'bold',
    'color': message.read ? '' : 'var(--ion-color-secondary)',
  });

  tableSettings = new TableSettings(
    [
      new TableColumn('admin.messages.date').withSortableField('sentAt', date => this.i18n.timestampToDateTimeString(date)).styleFromRowData(this.styleProvider),
      new TableColumn('admin.messages.from').withSortableField('email').styleFromRowData(this.styleProvider),
      new TableColumn('admin.messages.type').withSortableField('type', type => this.i18n.texts.pages.contact.types[type]).styleFromRowData(this.styleProvider),
      new TableColumn('admin.messages.message').withField('message', msg => msg.length < 200 ? msg : msg.substring(0, 200) + '...'),
    ],
    (request: PageRequest) => this.messagesService.getMessages(request),
    'admin.messages.error'
  ).withSelectable(() => true).withDefaultSort('sentAt', false);

  async openMessage(message: ContactMessageDto) {
    const modules = await Promise.all([
      import('./message-popup/message-popup.component'),
      import('@ionic/angular/modal-controller'),
    ]);
    const modal = await this.injector.get(modules[1].ModalController).create({
      component: modules[0].MessagePopupComponent,
      componentProps: {
        message
      }
    });
    await modal.present();
    if (!message.read) this.messagesService.markAsRead([message], true).subscribe();
    await modal.onDidDismiss();
    this.table?.refreshData();
  }

  selection: ContactMessageDto[] = [];

  countReadInSelection(): {read: number, unread: number} {
    let read = 0;
    let unread = 0;
    for (const msg of this.selection) {
      if (msg.read) read++;
      else unread++;
    }
    return {read, unread};
  }

  markAsRead(read: boolean): void {
    this.messagesService.markAsRead(this.selection, read).subscribe({
      complete: () => {
        this.table?.refreshData();
      },
      error: e => {
        logger.error(e);
        this.errorService.addNetworkError(e, 'admin.messages.error', []);
      }
    });
  }

  deleteMessages(): void {
    this.messagesService.deleteMessages(this.selection).subscribe({
      complete: () => {
        this.table?.refreshData();
      },
      error: e => {
        logger.error(e);
        this.errorService.addNetworkError(e, 'admin.messages.error', []);
      }
    });
  }

}
