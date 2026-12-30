import { Injectable, Injector, NgZone } from '@angular/core';
import { HttpService } from '../http/http.service';
import { TrailenceHttpRequest } from '../http/http-request';
import { BehaviorSubject, Observable, Subscriber, catchError, combineLatest, filter, first, firstValueFrom, from, map, of, switchMap, tap, throwError, timeout } from 'rxjs';
import { environment } from '@env/environment';
import { AuthResponse } from './auth-response';
import Dexie from 'dexie';
import { ActivatedRouteSnapshot, GuardResult, MaybeAsync, NavigationEnd, NavigationStart, Router, RouterStateSnapshot } from '@angular/router';
import { ApiError } from '../http/api-error';
import { LoginRequest } from './login-request';
import { DeviceInfo } from './device-info';
import { InitRenewRequest } from './init-renew-request';
import { RenewRequest } from './renew-request';
import { LoginShareRequest } from './login-share-request';
import { UserQuotas } from './user-quotas';
import { publicRoutes } from '@trailence/routes/package.routes';
import Trailence from '../trailence.service';
import { Arrays } from '@trailence/utils/arrays';
import { DbRegistryService } from '../database/storage/db.registry.service';
import { LocalFilesService } from '../local-files/local-files.service';
import { I18nService } from '../i18n/i18n.service';
import { filterDefined } from '@trailence/utils/rxjs/filter-defined';
import { isRobot } from '../http/robot';
import { AvailableLocales } from '../i18n/available-locales';
import { trailenceAppVersionCode } from '@trailence/trailence-version';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('auth.service');

export const ANONYMOUS_USER = 'anonymous@trailence.org';

export const LOCALSTORAGE_KEY_AUTH = 'trailence.auth';
const LOCALSTORAGE_KEY_ANONYMOUS_PREFS = 'trailence.anonymous_preferences';
const ANONYMOUS_TOAST_LAST_TIME_LOCAL_STORAGE_KEY = 'trailence.anonymous_toast_last_time';
const DB_SECURITY_PREFIX = 'trailence_security_';
const DB_SECURITY_TABLE = 'security';

const KEY_EXPIRATION_WEB = 31 * 24 * 60 * 60 * 1000; // 31 days
const KEY_EXPIRATION_NATIVE = 6 * 31 * 24 * 60 * 60 * 1000; // 6 months
const RENEW_KEY_AFTER_WEB = 7 * 24 * 60 * 60 * 1000; // 7 days
const RENEW_KEY_AFTER_NATIVE = 31 * 24 * 60 * 60 * 1000; // 31 days

const RENEW_TOKEN_BEFORE_EXPIRATION = 60000; // renew if expires in less than 1 minute

/*
On first login, or when logged out, the authentication is using username + password:
 - generate a new KeyPair
 - send username + password + public key to the server
 - if succeed, store the private key in the security table

When the token is expired, auto-renewal is done:
 - send email + random + signature using private key
 - the server checks the signature and returns a new token

After RENEW_KEY_AFTER_xxx the key is renewed together with the token:
 - generate a new KeyPair
 - renew sending the new public key
 - the server responds with the new token, and removed the previous key
*/

@Injectable({
  providedIn: 'root'
})
export class AuthService {

  private readonly _auth$ = new BehaviorSubject<AuthResponse | null | undefined>(undefined);
  private db?: Dexie;
  private _currentAuth?: Subscriber<AuthResponse | null>[];

  private readonly _userChanged$ = new BehaviorSubject<AuthResponse | undefined>(undefined);
  private readonly _permissionsChanged$ = new BehaviorSubject<AuthResponse | undefined>(undefined);

  constructor(
    private readonly injector: Injector,
    private readonly http: HttpService,
    private readonly router: Router,
    private readonly ngZone: NgZone,
  ) {
    http.addRequestInterceptor(r => this.addBearerToken(r));
    http.addRequestInterceptor(r => this.addTrailenceVersionHeader(r));
    let previous: AuthResponse | undefined = undefined;
    this._auth$.subscribe(auth => {
      if (auth?.email !== previous?.email) this._userChanged$.next(auth || undefined);
      if (auth?.email !== previous?.email ||
          (auth?.isAnonymous || false) !== (previous?.isAnonymous || false) ||
          (auth?.admin || false) !== (previous?.admin || false) ||
          !Arrays.sameContent((auth?.roles || []), (previous?.roles || []))
      ) this._permissionsChanged$.next(auth || undefined);
      previous = auth || undefined;
      if (auth === null) {
        const url = globalThis.location.pathname;
        if (!url.includes('/login') && !url.includes('/link') && url !== '/search-route' && !url.startsWith('/trail/trailence/') && !url.startsWith('/live-group/')) {
          if (!publicRoutes.some(r => {
            if ('/' + r.path === url) return true;
            for (const lang of Object.values(AvailableLocales))
              if ('/' + lang.key + '/' + r.path === url) return true;
            return false;
          })) {
            logger.debug('No auth, route not public => routing to /home or /login');
            void import('@ionic/angular/nav-controller')
            .then(m => {
              const navController = this.injector.get(m.NavController);
              if (url === '/') return navController.navigateRoot(['/home']);
              return navController.navigateRoot(['/login'], { queryParams: {returnUrl: url} });
            });
          }
        }
      } else if (auth) {
        void import('@ionic/angular/platform')
        .then(m => {
          const platform = this.injector.get(m.Platform);
          logger.info(
            'Using ' + auth.email +
            ', token expires at ' + new Date(auth.expires).toISOString() +
            ', complete = ' + auth.complete +
            ', admin = ' + auth.admin +
            ', roles = [' + (auth.roles || []).join() + ']' +
            ', searches = [' + (auth.enabledSearchTrails || []).join() + ']' +
            ', key expires at ' + new Date(auth.keyExpiresAt).toISOString() +
            ', renew key after ' + new Date(auth.keyCreatedAt + (platform.is('capacitor') ? RENEW_KEY_AFTER_NATIVE : RENEW_KEY_AFTER_WEB)).toISOString()
          );
          localStorage.setItem(LOCALSTORAGE_KEY_AUTH, JSON.stringify(auth));
          if (auth.isAnonymous && !platform.is('capacitor')) {
            const lastTimeStr = localStorage.getItem(ANONYMOUS_TOAST_LAST_TIME_LOCAL_STORAGE_KEY);
            const lastTime = lastTimeStr ? Number.parseInt(lastTimeStr) : 0;
            if (Number.isNaN(lastTime) || Date.now() - lastTime > 3 * 60 * 60 * 1000) {
              localStorage.setItem(ANONYMOUS_TOAST_LAST_TIME_LOCAL_STORAGE_KEY, '' + Date.now());
              const i18n = injector.get(I18nService);
              i18n.texts$.pipe(filterDefined(), first()).subscribe(() => {
                void import('@ionic/angular/toast-controller').then(ionic => injector.get(ionic.ToastController).create({
                  message: i18n.texts.toast_anonymous_account,
                  color: 'warning',
                  position: 'bottom',
                  duration: 60000,
                  swipeGesture: "vertical",
                  mode: "ios",
                  layout: "stacked",
                  buttons: [{
                    text: i18n.texts.buttons.close,
                    role: 'cancel',
                  }]
                })).then(t => t.present());
              });
            }
          }
        });
      }
    });
    router.events.subscribe(e => {
      if (e instanceof NavigationStart) {
        logger.debug('Navigate to ' + e.url, e.navigationTrigger);
      } else if (e instanceof NavigationEnd) {
        logger.debug('Navigation done to ' + e.url);
      }
    });
    router.events.pipe(
      filter(e => {
        if (e instanceof NavigationStart) {
          if (!e.url.startsWith('/link/')) return true;
        }
        return false;
      }),
      first(),
    ).subscribe(() => {
      if (this._auth$.value !== undefined) return;
      try {
        const authStored = localStorage.getItem(LOCALSTORAGE_KEY_AUTH);
        if (authStored) {
          const auth = JSON.parse(authStored) as AuthResponse;
          if (!auth.accessToken) throw new Error('No accessToken');
          if (!auth.expires) throw new Error('No expires');
          if (!auth.email) throw new Error('No email');
          if (!auth.keyId) throw new Error('No keyId');
          logger.info('Found stored authentication for user', auth.email);
          this.openDB(auth.email);
          this._auth$.next(auth);
        }
      } catch (error) {
        logger.error(error);
      }
      if (this._auth$.value === undefined) {
        logger.info('Not authenticated');
        this._auth$.next(null);
      }
    });
  }

  public get auth$(): Observable<AuthResponse | null> { return this._auth$.pipe(filter(auth => auth !== undefined)); }
  public get auth(): AuthResponse | null { return this._auth$.value ?? null; }

  public get email(): string | undefined { return this.auth?.email; }
  public hasRole(role: string): boolean { return !!this.auth?.roles?.find(r => r === role); }
  public hasRole$(role: string): Observable<boolean> { return this.auth$.pipe(map(a => !!a?.roles?.find(r => r === role))); }

  public get userChanged$(): Observable<AuthResponse | undefined> { return this._userChanged$; }
  public get permissionsChanged$(): Observable<AuthResponse | undefined> { return this._permissionsChanged$; }

  public preferencesUpdated(): void {
    const auth = this.auth;
    if (auth) {
      localStorage.setItem(LOCALSTORAGE_KEY_AUTH, JSON.stringify(auth));
      if (auth.isAnonymous)
        localStorage.setItem(LOCALSTORAGE_KEY_ANONYMOUS_PREFS, JSON.stringify(auth.preferences));
    }
  }

  public quotasUpdated(quotas: UserQuotas): void {
    const auth = this.auth;
    if (auth) {
      auth.quotas = quotas;
      localStorage.setItem(LOCALSTORAGE_KEY_AUTH, JSON.stringify(auth));
    }
  }

  public completed(): void {
    if (this._auth$.value && !this._auth$.value.complete) {
      this._auth$.value.complete = true;
      this._auth$.next(this._auth$.value);
    }
  }

  public guardAuthenticated(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): MaybeAsync<GuardResult> {
    return this._auth$.pipe(
      filter(auth => auth !== undefined),
      map(auth => {
        if (auth) return true;
        logger.debug('No auth on guarded page, routing to login page');
        return this.router.createUrlTree(['/login'], {queryParams: {returnUrl: state.url}});
      })
    );
  }

  public guardAdmin(): MaybeAsync<GuardResult> {
    return this._auth$.pipe(
      filter(auth => auth !== undefined),
      map(auth => {
        if (auth?.admin) return true;
        logger.debug('Not admin, routing to /');
        return this.router.createUrlTree(['/']);
      })
    );
  }

  private _info: any = undefined;
  private async getInfo() {
    if (this._info === undefined) this._info = (await Trailence.getInfo({})) ?? null;
    return this._info;
  }
  private getDeviceInfo(): Observable<DeviceInfo> {
    return from(Promise.all([
      this.getInfo(),
      import('@ionic/angular/platform'),
    ])).pipe(map(r => new DeviceInfo(this.injector.get(r[1].Platform), r[0])));
  }

  public login(email: string, password: string, captchaToken?: string): Observable<AuthResponse> {
    logger.info('start login for', email);
    return combineLatest([
      import('@ionic/angular/platform').then(m => this.injector.get(m.Platform)),
      this.getDeviceInfo(),
    ]).pipe(
      switchMap(([platform, deviceInfo]) => this.loginAndStoreKey(
        publicKeyBase64 => {
          logger.info('Sending login request for', email);
          return this.http.post<AuthResponse>(environment.apiBaseUrl + '/auth/v1/login', {
            email,
            password,
            publicKey: publicKeyBase64,
            deviceInfo,
            captchaToken,
            expiresAfter: platform.is('capacitor') ? KEY_EXPIRATION_NATIVE : KEY_EXPIRATION_WEB,
          } as LoginRequest)
        }
      )),
    );
  }

  public loginWithShareLink(token: string): Observable<AuthResponse> {
    return this.getDeviceInfo().pipe(switchMap(deviceInfo => this.loginAndStoreKey(
      publicKeyBase64 => this.http.post<AuthResponse>(environment.apiBaseUrl + '/auth/v1/share', {
        token,
        publicKey: publicKeyBase64,
        deviceInfo,
      } as LoginShareRequest)
    )));
  }

  private loginAndStoreKey(loginRequest: (publicKeyBase64: string) => Observable<AuthResponse>): Observable<AuthResponse> {
    logger.info('Generating key pair');
    return this.generateKeys().pipe(
      switchMap(keys =>
        loginRequest(keys.publicKeyBase64)
        .pipe(
          tap(response => {
            logger.info('login response received');
            this._auth$.next(response);
          }),
          switchMap(response =>
            from(this.openDB(response.email)
              .transaction('rw', DB_SECURITY_TABLE, tx =>
                tx.db.table<StoredSecurity, string>(DB_SECURITY_TABLE).put({email: response.email, privateKey: keys.keyPair.privateKey, keyId: response.keyId})
              )
            ).pipe(map(() => response))
          )
        )
      ),
    );
  }

  private generateKeys(): Observable<{keyPair: CryptoKeyPair, publicKeyBase64: string}> {
    return from(globalThis.crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 4096,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      false,
      ['sign', 'verify']
    )).pipe(
      switchMap(keyPair =>
        from(globalThis.crypto.subtle.exportKey('spki', keyPair.publicKey)).pipe(
          map(pk => ({keyPair: keyPair, publicKeyBase64: btoa(String.fromCharCode(...new Uint8Array(pk)))})) // NOSONAR
        )
      )
    );
  }

  public loginAnonymous(): Observable<AuthResponse> {
    let preferences = {};
    try {
      preferences = JSON.parse(localStorage.getItem(LOCALSTORAGE_KEY_ANONYMOUS_PREFS) ?? '{}');
    } catch (e) { /* ignore */ } // NOSONAR
    const response: AuthResponse = {
      accessToken: 'anonymous',
      expires: 99999999999999,
      email: ANONYMOUS_USER,
      keyId: '1',
      keyCreatedAt: Date.now(),
      keyExpiresAt: 99999999999999,
      preferences,
      complete: false,
      admin: false,
      quotas: {
        collectionsUsed: 0,
        collectionsMax: 10,
        trailsUsed: 0,
        trailsMax: 10000,
        tracksUsed: 0,
        tracksMax: 25000,
        tracksSizeUsed: 0,
        tracksSizeMax: 100000000,
        photosUsed: 0,
        photosMax: 1000,
        photosSizeUsed: 0,
        photosSizeMax: 1000000000,
        tagsUsed: 0,
        tagsMax: 1000,
        trailTagsUsed: 0,
        trailTagsMax: 100000,
        sharesUsed: 0,
        sharesMax: 0,
      },
      allowedExtensions: [],
      isAnonymous: true,
    };
    this._auth$.next(response);
    return of(response);
  }

  public logout(withDelete: boolean): Observable<any> {
    const email = this.email;
    if (!email) return of(true);
    let logout$: Promise<any> = Promise.resolve(true);
    localStorage.removeItem(LOCALSTORAGE_KEY_AUTH);
    const auth = this._auth$.value;
    if (auth && !auth.isAnonymous) {
      logout$ = logout$.then(() => firstValueFrom(this.http.delete(environment.apiBaseUrl + '/auth/v1/mykeys/' + auth.keyId)).catch(_ => true)); // NOSONAR
    }
    if (this.db) {
      const db = this.db;
      this.db = undefined;
      logout$ = logout$.then(() => db.delete().then(() => db.close()).catch(_ => true)); // NOSONAR
    }
    logout$ = logout$.then(() => this._auth$.next(null));
    if (withDelete) {
      for (let i = 0; i < localStorage.length; ++i) {
        const key = localStorage.key(i);
        if (key?.startsWith('trailence')) {
          localStorage.removeItem(key);
          i--;
        }
      }
      logout$ = logout$.then(() => this.injector.get(DbRegistryService).closeAllUserSpecific$())
      .then(() => Dexie.getDatabaseNames())
      .then(names => {
        const deletes: Promise<any>[] = [];
        for (const name of names) {
          if (name.startsWith('trailence_') && name.endsWith('_' + email)) {
            deletes.push(Dexie.delete(name));
          }
        }
        return Promise.all(deletes);
      })
      .then(() => {
        const localFiles = this.injector.get(LocalFilesService);
        if (!localFiles.supported()) return true;
        return localFiles.deleteDirectoryAndContent(email);
      });
    }
    return from(logout$);
  }

  private requireAuth(): Observable<{auth: AuthResponse | null, isRenewed: boolean}> {
    return this._auth$.pipe(
      filter(auth => auth !== undefined),
      switchMap(auth => {
        if (!auth || auth.expires - Date.now() - RENEW_TOKEN_BEFORE_EXPIRATION > 0) return of({auth, isRenewed: false});
        return this.renewAuth().pipe(map(auth => ({auth, isRenewed: true})));
      }),
      first()
    );
  }

  public forceRenew(): void {
    this.renewAuth().subscribe();
  }

  private renewAuth(): Observable<AuthResponse | null> {
    return new Observable<AuthResponse | null>(
      subscriber => {
        if (this._currentAuth) {
          this._currentAuth.push(subscriber);
        } else {
          const subscribers = [subscriber];
          this._currentAuth = subscribers;
          this.doRenewAuth().subscribe({
            next: result => {
              if (this._currentAuth !== subscribers) return;
              this._currentAuth = undefined;
              for (const s of subscribers) {
                s.next(result);
                s.complete();
              }
            },
            error: e => {
              if (this._currentAuth !== subscribers) return;
              this._currentAuth = undefined;
              for (const s of subscribers) {
                s.error(e);
              }
            },
          });
        }
      }
    );
  }

  private doRenewAuth(): Observable<AuthResponse | null> {
    const current = this._auth$.value;
    if (!current || current.isAnonymous) return of(null);
    logger.info('Authenticating ' + current.email);
    return from(this.db!.transaction<StoredSecurity | undefined>('r', DB_SECURITY_TABLE, tx => tx.table<StoredSecurity, string>(DB_SECURITY_TABLE).get(current.email)))
    .pipe(
      switchMap(security => {
        if (!security) {
          this._auth$.next(null);
          return of(null);
        }
        return this.http.post<{random:string}>(environment.apiBaseUrl + '/auth/v1/init_renew', {email: security.email, keyId: security.keyId} as InitRenewRequest)
        .pipe(
          timeout(30000),
          switchMap(initResponse =>
            from(globalThis.crypto.subtle.sign('RSASSA-PKCS1-v1_5', security.privateKey, new TextEncoder().encode(security.email + initResponse.random)))
            .pipe(map(signature => ({signature, randomBase64: initResponse.random, keyId: security.keyId})))
          ),
          catchError(error => {
            if (error instanceof ApiError) {
              if (error.httpCode === 403) {
                logger.warn('The server refused our authentication key id ' + security.keyId);
                void this.db?.table<StoredSecurity, string>(DB_SECURITY_TABLE).delete(current.email);
                this._auth$.next(null);
                return of(null);
              }
            }
            return throwError(() => error);
          }),
          switchMap(result => this.getDeviceInfo().pipe(map(deviceInfo => ({result, deviceInfo}))))
        )
      }),
      switchMap(r => from(import('@ionic/angular/platform').then(m => ({r, platform: this.injector.get(m.Platform)})))),
      switchMap(r => {
        const result = r.r?.result;
        if (!result) return of(null);
        const deviceInfo = r.r!.deviceInfo;
        const request = {
          email: current.email,
          random: result.randomBase64,
          keyId: result.keyId,
          signature: btoa(String.fromCharCode(...new Uint8Array(result.signature))), // NOSONAR
          deviceInfo,
        } as RenewRequest;
        if (current.keyCreatedAt + (r.platform.is('capacitor') ? RENEW_KEY_AFTER_NATIVE : RENEW_KEY_AFTER_WEB) > Date.now())
          return this.http.post<AuthResponse>(environment.apiBaseUrl + '/auth/v1/renew', request).pipe(timeout(30000));
        // renew the key
        logger.info('Renew token with new key pair');
        return this.generateKeys().pipe(
          switchMap(keys => {
            request.newPublicKey = keys.publicKeyBase64;
            request.newKeyExpiresAfter = r.platform.is('capacitor') ? KEY_EXPIRATION_NATIVE : KEY_EXPIRATION_WEB;
            return this.http.post<AuthResponse>(environment.apiBaseUrl + '/auth/v1/renew', request).pipe(
              timeout(30000),
              switchMap(response =>
                from(this.db!.transaction('rw', DB_SECURITY_TABLE, tx =>
                  tx.db.table<StoredSecurity, string>(DB_SECURITY_TABLE).put({email: response.email, privateKey: keys.keyPair.privateKey, keyId: response.keyId})
                ))
                .pipe(map(() => response))
              )
            );
          }),
        );
      }),
      tap(response => this._auth$.next(response))
    );
  }

  private openDB(email: string): Dexie {
    return this.ngZone.runOutsideAngular(() => {
      if (this.db) this.db.close();
      const db = new Dexie(DB_SECURITY_PREFIX + email);
      const stores: any = {};
      stores[DB_SECURITY_TABLE] = 'email';
      db.version(1).stores(stores);
      this.db = db;
      this.injector.get(DbRegistryService).dbUsed(DB_SECURITY_PREFIX + email, undefined);
      return db;
    });
  }

  private addBearerToken(request: TrailenceHttpRequest): Observable<TrailenceHttpRequest> | TrailenceHttpRequest {
    if (!request.url.startsWith(environment.apiBaseUrl + '/') ||
      request.url === environment.apiBaseUrl + '/auth/v1/login' ||
      request.url === environment.apiBaseUrl + '/auth/v1/init_renew' ||
      request.url === environment.apiBaseUrl + '/auth/v1/renew' ||
      request.url === environment.apiBaseUrl + '/auth/v1/share' ||
      request.url === environment.apiBaseUrl + '/auth/v1/captcha' ||
      request.url === environment.apiBaseUrl + '/auth/v1/forgot' ||
      request.url === environment.apiBaseUrl + '/user/v1/resetPassword' ||
      request.url === environment.apiBaseUrl + '/user/v1/sendRegisterCode' ||
      request.url === environment.apiBaseUrl + '/user/v1/registerNewUser' ||
      (request.url.startsWith(environment.apiBaseUrl + '/user/v1/changePassword') && request.method === 'DELETE') ||
      (request.url.startsWith(environment.apiBaseUrl + '/user/v1/sendDeletionCode') && request.method === 'DELETE') ||
      (request.url.startsWith(environment.apiBaseUrl + '/avatar/v1/public/') && request.method === 'GET')
    ) {
        return request;
      }
    const optional =
      request.url === environment.apiBaseUrl + '/contact/v1' ||
      request.url === environment.apiBaseUrl + '/donation/v1/status' ||
      (request.url.startsWith(environment.apiBaseUrl + '/public/') && !request.url.endsWith('/mine')) ||
      request.url.startsWith(environment.apiBaseUrl + '/trail-link/v1/trail/') ||
      request.url.startsWith(environment.apiBaseUrl + '/trail-link/v1/photo/')
      ;
    const optionalNoRobot =
      request.url.startsWith(environment.apiBaseUrl + '/live-group/v1') ||
      request.url.startsWith(environment.apiBaseUrl + '/geo-data/')
      ;

    return this.requireAuth().pipe(
      filter(auth => {
        if (auth || optional) return true;
        if (optionalNoRobot && !isRobot()) return true;
        logger.warn('Request cancelled because no authentication', request.url);
        return false; // cancel request if not authenticated
      }),
      switchMap(authRenew => {
        if (authRenew.auth?.accessToken && authRenew.auth.expires > Date.now() && !authRenew.auth.isAnonymous) {
          if (authRenew.isRenewed && request.options?.custom?.['errorIfRenewAuth'])
            return throwError(() => request.options!.custom!['errorIfRenewAuth']());
          request.headers['Authorization'] = 'Bearer ' + authRenew.auth.accessToken;
        }
        return of(request);
      })
    );
  }

  private addTrailenceVersionHeader(request: TrailenceHttpRequest): Observable<TrailenceHttpRequest> | TrailenceHttpRequest {
    if (!request.url.startsWith(environment.apiBaseUrl + '/')) return request;
    request.headers['X-Trailence-Version'] = '' + trailenceAppVersionCode;
    return request;
  }

}

interface StoredSecurity {
  email: string;
  privateKey: CryptoKey;
  keyId: string;
}
