import { ChangeDetectorRef, Component, EventEmitter, Input, NgZone, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, ChangeDetectionStrategy, Injector } from '@angular/core';
import { Photo } from '@trailence/model/photo';
import { PhotoComponent } from '../photo/photo.component';
import { BrowserService } from '@trailence/services/browser/browser.service';
import { IdGenerator } from '@trailence/utils/component-utils';
import { Subscription } from 'rxjs';
import { NgClass, NgStyle } from '@angular/common';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { Gesture, GestureDetail } from '@ionic/core';

@Component({
    selector: 'app-photos-slider',
    templateUrl: './photos-slider.component.html',
    styleUrls: ['./photos-slider.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
      IonIcon, IonButton,
      NgStyle, NgClass,
      PhotoComponent,
    ]
})
export class PhotosSliderComponent implements OnInit, OnDestroy, OnChanges {

  @Input() photos: Photo[] = [];
  @Input() index: number = 0;
  @Input() width?: number;
  @Input() height?: number;
  @Input() zoomable = false;
  @Input() preLoadNext = false;
  @Output() indexChange = new EventEmitter<number>();

  items: Item[] = [];
  screenWidth = 1;
  screenHeight = 1;
  scroll: number = 0;
  id = IdGenerator.generateId();

  private browserSubscription?: Subscription;
  private gesture?: Gesture;

  constructor(
    private readonly browser: BrowserService,
    private readonly changesDetector: ChangeDetectorRef,
    private readonly ngZone: NgZone,
    private readonly injector: Injector,
  ) {
  }

  private destroyed = false;
  ngOnDestroy(): void {
    this.destroyed = true;
    this.browserSubscription?.unsubscribe();
    this.gesture?.destroy();
  }

  ngOnInit(): void {
    setTimeout(() => {
      if (this.destroyed) return;
      let lastTimestamp = 0;
      const move = (detail: GestureDetail) => {
        this.scroll = this.index * this.screenWidth + detail.startX - detail.currentX;
        this.changesDetector.detectChanges();
        detail.event.stopPropagation();
        detail.event.preventDefault();
        lastTimestamp = detail.event.timeStamp;
      };
      const end = (detail: GestureDetail) => {
        if (this.index > 0 && detail.currentX - detail.startX > (this.screenWidth > 300 ? 50 : 20)) {
          this.previous();
        } else if (this.index < this.photos.length - 1 && detail.startX - detail.currentX > (this.screenWidth > 300 ? 50 : 20)) {
          this.next();
        } else {
          this.scroll = this.index * this.screenWidth;
          this.changesDetector.detectChanges();
        }
        detail.event.stopPropagation();
        detail.event.preventDefault();
        lastTimestamp = detail.event.timeStamp;
      };
      const element = document.getElementById(this.id + '-photos-container')!;
      this.ngZone.runOutsideAngular(() => {
        void import('@ionic/angular/gesture-controller')
        .then(m => this.injector.get(m.GestureController))
        .then(gestureController => {
          this.gesture = gestureController.create({
            el: element,
            threshold: this.screenWidth > 300 ? 15 : 5,
            direction: 'x',
            gestureName: 'photos-slider',
            onMove: move,
            onEnd: end,
            onStart: event => event.event.stopPropagation()
          }, false);
          this.gesture.enable();
          element.addEventListener('click', event => {
            if (event.timeStamp - lastTimestamp < 0.5) {
              event.preventDefault();
              event.stopPropagation();
            }
          });
        });
      });
    }, 0);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.width && this.height) {
      this.browserSubscription?.unsubscribe();
      this.browserSubscription = undefined;
      this.screenWidth = this.width;
      this.screenHeight = this.height;
    } else {
      this.screenWidth = this.browser.width;
      this.screenHeight = this.browser.height;
      this.browserSubscription ??= this.browser.resize$.subscribe(size => {
        this.scroll = this.scroll / this.screenWidth * size.width;
         this.screenWidth = size.width;
         this.screenHeight = size.height;
      });
    }
    this.items = this.photos.map((p, index) => ({
      photo: p,
      index,
      loaded: index === this.index || (this.preLoadNext && (index === this.index - 1 || index === this.index + 1)),
    }));
    this.scroll = this.index * this.screenWidth;
  }

  previous(): void {
    if (this.index === 0) return;
    this.index--;
    this.indexChanged();
  }

  next(): void {
    if (this.index >= this.photos.length - 1) return;
    this.index++;
    this.indexChanged();
  }

  private updateLoadedTimeout: any;
  private indexChanged(): void {
    this.preLoadNext = true;
    if (this.updateLoadedTimeout) {
      clearTimeout(this.updateLoadedTimeout);
    }
    this.scroll = this.index * this.screenWidth;
    this.changesDetector.detectChanges();
    this.updateLoadedTimeout = setTimeout(() => {
      this.updateLoadedTimeout = undefined;
      for (const item of this.items) item.loaded = item.index === this.index || (this.preLoadNext && (item.index === this.index - 1 || item.index === this.index + 1));
      this.changesDetector.detectChanges();
    }, 500);
    this.indexChange.emit(this.index);
  }

}

interface Item {
  photo: Photo;
  index: number;
  loaded: boolean;
}
