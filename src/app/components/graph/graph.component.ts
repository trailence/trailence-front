import { ChangeDetectorRef, Component, ElementRef, Injector, Input, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { BaseChartDirective } from 'ng2-charts';
import { AbstractComponent, IdGenerator } from '@trailence/utils/component-utils';
import { BrowserService } from '@trailence/services/browser/browser.service';
import { combineLatest, concat, debounceTime, of, Subscription } from 'rxjs';
import { PreferencesService } from '@trailence/services/preferences/preferences.service';
import { NgStyle } from '@angular/common';
import { GraphConfig, GraphConfigSource, GraphProvider } from './graph-config';
import { ObserverHelper } from '@trailence/utils/observer-helper';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { GestureController } from '@ionic/angular/gesture-controller';
import { Gesture } from '@ionic/core';

type State = {source?: GraphConfigSource<any>, provider?: GraphProvider<any>};

@Component({
  selector: 'app-graph',
  templateUrl: './graph.component.html',
  styleUrl: './graph.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonIcon, IonButton,
    BaseChartDirective,
    NgStyle,
  ]
})
export class GraphComponent extends AbstractComponent<State> {

  @Input() source?: GraphConfigSource<any>;
  @Input() provider?: GraphProvider<any>;

  config?: GraphConfig;
  width?: number;
  height?: number;
  id = IdGenerator.generateId();

  private subscription?: Subscription;
  private styles?: CSSStyleDeclaration;

  @ViewChild('canvas', {read: BaseChartDirective}) canvas?: BaseChartDirective;

  constructor(
    injector: Injector,
    private readonly browser: BrowserService,
    changeDetector: ChangeDetectorRef,
    private readonly gestureController: GestureController,
  ) {
    super(injector);
    changeDetector.detach();
  }

  protected override getComponentState(): State {
    return {source: this.source, provider: this.provider};
  }

  private _init = false;

  protected override onComponentStateChanged(): void {
    if (!this.provider || !this.source) return;
    this._init = true;
    this.byStateAndVisible.subscribe(
      combineLatest([
        this.source.source$,
        this.injector.get(PreferencesService).preferences$,
        concat(of(null), this.browser.resize$.pipe(debounceTime(300))),
      ]),
      ([src]) => this.resetChart(src)
    );
  }

  protected override destroyComponent(): void {
    this.subscription?.unsubscribe();
    this._visibilityObserver.disconnect();
  }

  public resetChart(src: any): void {
    this.ngZone.runOutsideAngular(() => {
      this.width = undefined;
      this.height = undefined;
      this.styles = undefined;
      this.subscription?.unsubscribe();
      this.subscription = undefined;
      this.gesture?.destroy();
      this.gesture = undefined;
      this.scrollElement?.removeEventListener('scroll', this.scrollListener);
      this.scrollElement = undefined;
      if (this._visibilityTimeout) {
        clearTimeout(this._visibilityTimeout);
        this._visibilityTimeout = undefined;
      }
      this._visibilityObserver.disconnect();
      if (this.visible && src && this.provider)
        this._visibilityTimeout = setTimeout(() => this.waitForVisible(src), 0);
    });
    if (this._init)
      this.changesDetection.detectChanges();
  }

  private readonly _visibilityObserver = new ObserverHelper();
  private _visibilityTimeout?: any;
  private waitForVisible(src: any): void {
    this._visibilityTimeout = undefined;
    this._visibilityObserver.observe(this.injector.get(ElementRef).nativeElement, e => {
      const w = e.boundingClientRect.width;
      const h = e.boundingClientRect.height;
      if (w > 100 && h > 100) {
        this.styles ??= getComputedStyle(e.target);
        this.buildChart(src, w, h);
      } else {
        this._visibilityTimeout = setTimeout(() => this.waitForVisible(src), 250);
      }
    });
  }

  hasNavigation = false;
  navigationOffset = 0;
  maxNavigationOffset = 0;
  allLabels: string[] = [];
  allData: number[][] = [];

  private buildChart(src: any, width: number, height: number): void {
    this.subscription = this.provider!.buildGraphConfig(src, width, height, this.styles!).subscribe(cfg => {
      this.hasNavigation = false;
      this.navigationOffset = 0;
      this.maxNavigationOffset = 0;
      this.allData = [];
      this.gesture?.destroy();
      this.gesture = undefined;
      this.scrollElement?.removeEventListener('scroll', this.scrollListener);
      this.scrollElement = undefined;
      if (cfg) {
        this.allData = cfg.data!.datasets.map(ds => ds.data as number[]);
        this.allLabels = cfg.data!.labels as string[];
        const nb = this.allData[0].length;
        if (cfg.maxDataShown !== undefined && nb > cfg.maxDataShown) {
          this.hasNavigation = true;
          this.maxNavigationOffset = nb - cfg.maxDataShown;
          this.navigationOffset = this.maxNavigationOffset;
        }
      }
      this.config = cfg;
      if (this.hasNavigation) {
        this.width = width - 50;
        this.height = height - 20;
        this.moveDataWithOffset();
        this.createGesture();
        this.updateScrollBar();
      } else {
        this.width = width;
        this.height = height;
      }
      this.changesDetection.detectChanges();
    });
  }

  private moveDataWithOffset(): void {
    for (let ds = 0; ds < this.allData.length; ds++) {
      this.config!.data!.datasets[ds].data = this.allData[ds].slice(this.navigationOffset, this.navigationOffset + this.config!.maxDataShown!);
    }
    this.config!.data!.labels = this.allLabels.slice(this.navigationOffset, this.navigationOffset + this.config!.maxDataShown!);
  }

  navigation(diff: number, fromScrollbar = false): void {
    if (!this.canvas?.chart) return;
    this.navigationOffset += diff;
    this.moveDataWithOffset();
    if (!fromScrollbar)
      this.updateScrollBar();
    this.canvas.chart.update('none');
    this.changesDetection.detectChanges();
  }

  private scrollElement?: HTMLElement;
  private readonly scrollListener = (event: Event) => {
    if (!this.scrollElement) return;
    const offset = Math.floor(this.scrollElement.scrollLeft / 20);
    if (offset !== this.navigationOffset) {
      this.navigation(offset - this.navigationOffset, true);
    }
  };
  updateScrollBar(): void {
    setTimeout(() => {
      const element = document.getElementById('navigation-scroll-bar-' + this.id);
      if (!element) return;
      element.scrollLeft = this.navigationOffset * 20;
      if (this.scrollElement !== element) {
        this.scrollElement?.removeEventListener('scroll', this.scrollListener);
      }
      this.scrollElement = element;
      this.scrollElement.addEventListener('scroll', this.scrollListener);
    }, 0);
  }

  private gesture?: Gesture;
  private createGesture(): void {
    if (this.gesture || this.config?.maxDataShown === undefined) return;
    const element = document.getElementById(this.id);
    if (!element) {
      setTimeout(() => this.createGesture(), 10);
      return;
    }
    const threshold = this.canvas!.chart!.chartArea.width / this.config.maxDataShown;
    let initialOffset = this.navigationOffset;
    this.gesture = this.gestureController.create({
      el: element,
      threshold,
      direction: 'x',
      gestureName: 'stats-graph-scroll',
      onStart: detail => {
        initialOffset = this.navigationOffset;
        detail.event.stopPropagation();
        detail.event.preventDefault();
      },
      onMove: detail => {
        const move = Math.floor((detail.currentX - detail.startX) / threshold);
        const newOffset = Math.max(0, Math.min(initialOffset - move, this.maxNavigationOffset));
        if (newOffset !== this.navigationOffset) {
          this.navigation(newOffset - this.navigationOffset);
        }
        detail.event.stopPropagation();
        detail.event.preventDefault();
      },
      onEnd: detail => {
        detail.event.stopPropagation();
        detail.event.preventDefault();
      },
    });
    this.gesture.enable();
  }

}
