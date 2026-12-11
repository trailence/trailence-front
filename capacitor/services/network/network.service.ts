import { Injectable, Injector } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { INetworkService, PingResponse, sameOsmDataVersions } from '@trailence/services/network/network.interface';
import { ConnectionStatus, Network } from '@capacitor/network';
import { HttpClientService } from '@trailence/services/http/http-client.service';
import { HttpMethod, TrailenceHttpRequest } from '@trailence/services/http/http-request';
import { environment } from '@env/environment';
import { HttpService } from '@trailence/services/http/http.service';
import { StringUtils } from '@trailence/utils/string-utils';
import { trailenceAppVersionCode } from '@trailence/trailence-version';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('network.service');

@Injectable({
  providedIn: 'root'
})
export class NetworkService implements INetworkService {

  private readonly _server$ = new BehaviorSubject<PingResponse | null>(null);
  private readonly _internet$ = new BehaviorSubject<boolean>(false);
  private _cache = new Map<string, {connected: boolean, timestamp: number}>();

  constructor(
    private readonly http: HttpClientService,
    httpService: HttpService,
    private readonly injector: Injector,
  ) {
    void Network.getStatus().then(status => {
      this.updateStatus(status);
    });
    void Network.addListener('networkStatusChange', status => {
      const previous = this._cache.get(status.connectionType);
      if (status.connectionType !== 'none' && previous && previous.connected === status.connected && Date.now() - previous.timestamp < 60000)
        return;
      this._cache.set(status.connectionType, {connected: status.connected, timestamp: Date.now()});
      logger.info('network status changed', status);
      this.updateStatus(status);
    });
    httpService.addResponseInterceptor(response => {
      if (response.status === 0) {
        if (this._server$.value)
          setTimeout(() => {
            if (this._server$.value) {
              this._server$.next(null);
              setTimeout(() => this.checkServerConnection(++this.countPing, 1), 1000);
            }
          }, 0);
      }
      return response;
    });
  }

  get server(): PingResponse | null { return this._server$.value; }
  get server$(): Observable<PingResponse | null> { return this._server$; }

  get internet(): boolean { return this._internet$.value; }
  get internet$(): Observable<boolean> { return this._internet$; }

  private countPing = 0;
  private countNet = 0;

  private updateStatus(status: ConnectionStatus): void {
    logger.info('Network changed', status, 'ping server');
    this.checkServerConnection(++this.countPing, 1);
    const c2 = ++this.countNet;
    setTimeout(() => {
      if (c2 === this.countNet && status.connected !== this._internet$.value) {
        this._internet$.next(status.connected);
      }
    }, 1000);
  }

  private checkServerConnection(count: number, trial: number): void {
    if (count !== this.countPing) return;
    this.http.send(new TrailenceHttpRequest(HttpMethod.GET, environment.apiBaseUrl + '/ping'))
    .subscribe(response => {
      if (count !== this.countPing) return;
      let status: PingResponse | null;
      if (response.status === 200) {
        const ping = response.body as PingResponse;
        logger.info('Server ping response received: connected on ' + environment.apiBaseUrl, ping);
        const minSupportedVersion = StringUtils.versionNameToVersionCode(ping.minSupportedVersion);
        if (minSupportedVersion === undefined || minSupportedVersion > trailenceAppVersionCode) {
          logger.info('We are on an obselete version ! please update');
          status = null;
          const i18n = this.injector.get(I18nService);
          void import('@ionic/angular/alert-controller')
          .then(module => this.injector.get(module.AlertController))
          .then(alertController => alertController.create({
            header: i18n.texts.obsolete_message.title,
            message: i18n.texts.obsolete_message.message,
            buttons: [{
              text: i18n.texts.buttons.understood,
              role: 'cancel'
            }]
          }))
          .then(a => a.present());
        } else {
          status = ping;
        }
      } else {
        logger.info('Server ping response error (' + response.status + '): not connected');
        status = null;
        if (trial < 3) setTimeout(() => this.checkServerConnection(count, trial + 1), trial * 250);
        else if (trial < 10) setTimeout(() => this.checkServerConnection(count, trial + 1), 1000);
        else if (trial < 15) setTimeout(() => this.checkServerConnection(count, trial + 1), 15000);
        else if (trial < 20) setTimeout(() => this.checkServerConnection(count, trial + 1), 60000);
        else setTimeout(() => this.checkServerConnection(count, trial + 1), 5 * 60000);
      }
      if ((status === null && this._server$.value !== null) ||
          (status !== null && this._server$.value === null) ||
          (status !== null && this._server$.value !== null && (status.minSupportedVersion !== this._server$.value.minSupportedVersion || sameOsmDataVersions(status.osmDataVersions, this._server$.value.osmDataVersions)))
      ) {
        this._server$.next(status);
      }
    });
  }

}
