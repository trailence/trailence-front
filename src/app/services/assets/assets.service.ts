import { HttpClient } from '@angular/common/http';
import { Injectable, NgZone } from "@angular/core";
import { addIcons } from 'ionicons';
import { firstValueFrom, Observable, Subscriber } from "rxjs";
import { ICONS } from './icons';
import { environment } from '@env/environment';
import { getLogger } from '@trailence/utils/console';

const logger = getLogger('assets.service');

const ICONS_VERSION = '12';
const iconsPath = '/icons.' + ICONS_VERSION + '.svg';

@Injectable({
  providedIn: "root"
})
export class AssetsService {

  constructor(private readonly http: HttpClient, private readonly ngZone: NgZone) {
    this.loadIcons();
    const ionIcons: {[key: string]: string} = {};
    for (const iconName of ICONS) ionIcons[iconName] = 'assets/.icon/' + iconName + '.svg';
    addIcons(ionIcons);
    // override fetch to intercept ion icons calls, and use our cache
    const originalFetch: (input: string | URL | globalThis.Request, init?: RequestInit) => Promise<Response> = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if (typeof input === 'string' && input.startsWith('assets/.icon/') && input.endsWith('.svg')) {
        const iconName = input.substring(13, input.length - 4);
        return firstValueFrom(this.getIcon(iconName, false)).then(svg => {
          const text = svg.outerHTML;
          return {
            ok: true,
            text: () => Promise.resolve(text),
          } as Response;
        });
      }
      return originalFetch(input, init);
    };
  }

  private _loading: {icon: string, clone: boolean, subscriber: Subscriber<SVGSVGElement>}[] | undefined = [];
  private readonly _icons = new Map<string, SVGSVGElement>();

  private loadIcons(): void {
    const start = Date.now();
    this.ngZone.runOutsideAngular(() => {
      this.http.get(environment.assetsUrl + iconsPath, {responseType: 'text'}).subscribe(text => {
        const el = document.createElement('html');
        el.innerHTML = text;
        const parentEl = el.getElementsByTagName('icons').item(0)!;
        for (let i = 0; i < parentEl.children.length; ++i) {
          const iconChild = parentEl.children.item(i)!;
          if (iconChild.tagName.toLowerCase() !== 'icon') continue;
          const names = iconChild.getAttribute('names')!.split(',');
          const svg = iconChild.children.item(0)! as SVGSVGElement;
          for (const name of names) this._icons.set(name, svg);
        }
        logger.info('Icons loaded (' + (Date.now() - start) + 'ms.)');
        const subscribers = this._loading!;
        this._loading = undefined;
        for (const s of subscribers) {
          this.getIcon(s.icon, s.clone).subscribe({
            next: svg => {
              s.subscriber.next(svg);
              s.subscriber.complete();
            },
            error: e => s.subscriber.error(e),
          });
        }
      });
    });
  }

  public getIcon(iconName: string, clone: boolean = true): Observable<SVGSVGElement> {
    return new Observable<SVGSVGElement>(observer => {
      if (this._loading !== undefined) {
        this._loading.push({icon: iconName, clone, subscriber: observer});
        return;
      }
      const svg = this._icons.get(iconName);
      if (!svg) {
        observer.error(new Error('Icon not found: ' + iconName));
        return;
      }
      observer.next(clone ? svg.cloneNode(true) as SVGSVGElement : svg);
      observer.complete();
    });
  }


  public loadJson(url: string): Observable<any> {
    return this.http.get(url);
  }

  private readonly _jsLoaded: string[] = [];
  private readonly _jsLoading = new Map<string, ((a:any) => void)[]>();

  public loadJs(name: string, type?: string): Promise<any> {
    return new Promise((resolve) => {
      if (this._jsLoaded.includes(name)) {
        resolve(null);
        return;
      }
      const loading = this._jsLoading.get(name);
      if (loading) {
        loading.push(resolve);
        return;
      }
      this._jsLoading.set(name, [resolve]);
      const script = document.createElement('SCRIPT') as HTMLScriptElement;
      script.onload = () => {
        logger.info('JS loaded', name);
        const listeners = this._jsLoading.get(name);
        this._jsLoading.delete(name);
        this._jsLoaded.push(name);
        for (const listener of listeners!) listener(null);
      }
      if (type) script.type = type;
      script.src = environment.assetsUrl + '/' + name;
      document.body.appendChild(script);
    });
  }

  private readonly _loadedCss: string[] = [];
  private readonly _cssLoading = new Map<string, ((a:any) => void)[]>();

  public loadCss(name: string, path: string = environment.assetsUrl + '/'): Promise<any> {
    const filename = path + name;
    return new Promise((resolve) => {
      if (this._loadedCss.includes(filename)) {
        resolve(null);
        return;
      }
      const loading = this._cssLoading.get(filename);
      if (loading) {
        loading.push(resolve);
        return;
      }
      this._cssLoading.set(filename, [resolve]);
      const style = document.createElement('LINK') as HTMLLinkElement;
      style.rel = "stylesheet";
      style.onload = () => {
        logger.info('CSS loaded', filename);
        const listeners = this._cssLoading.get(filename);
        this._cssLoading.delete(filename);
        this._loadedCss.push(filename);
        for (const listener of listeners!) listener(null);
      };
      style.href = filename;
      document.getElementsByTagName('HEAD')[0].appendChild(style);
    });
  }

}
