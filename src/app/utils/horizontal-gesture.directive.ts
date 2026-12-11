import { Directive, ElementRef, EventEmitter, Injector, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { Gesture, GestureDetail } from '@ionic/core';

@Directive({
  selector: '[horizontalGesture]'
})
export class HorizontalGestureDirective implements OnDestroy, OnChanges {

  @Input() horizontalGesture: boolean = true;
  @Input() horizontalGestureThreshold: number = 5;
  @Input() horizontalGestureMinimum: number = 20;
  @Output() horizontalGesturePerformed = new EventEmitter<any>();

  private gesture?: Gesture;
  private readonly mouseDownListener = (e: MouseEvent) => e.preventDefault();
  private destroyed = false;

  constructor(
    private readonly el: ElementRef,
    private readonly injector: Injector,
  ) {
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['horizontalGesture']) {
      this.gesture?.destroy();
      this.gesture = undefined;
      this.el.nativeElement.removeEventListener('mousedown', this.mouseDownListener);
      this.el.nativeElement.removeEventListener('touchdown', this.mouseDownListener);
      if (changes['horizontalGesture'].currentValue) {
        this.el.nativeElement.style.position = 'relative';
        this.el.nativeElement.style.left = '0px';
        this.el.nativeElement.addEventListener('mousedown', this.mouseDownListener);
        this.el.nativeElement.addEventListener('touchdown', this.mouseDownListener);
        void import('@ionic/angular/gesture-controller')
        .then(m => this.injector.get(m.GestureController))
        .then(gestureController => {
          if (this.destroyed) return;
          this.gesture = gestureController.create({
            el: this.el.nativeElement,
            threshold: this.horizontalGestureThreshold,
            direction: 'x',
            gestureName: 'photos-slider',
            onMove: detail => this.onMove(detail),
            onEnd: detail => this.onEnd(detail),
            onStart: detail => this.onStart(detail),
            passive: false,
          }, true);
          this.gesture.enable();
        });
      }
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.gesture?.destroy();
    this.el.nativeElement.removeEventListener('mousedown', this.mouseDownListener);
    this.el.nativeElement.removeEventListener('touchdown', this.mouseDownListener);
  }

  private onStart(detail: GestureDetail): void {
    detail.event.stopPropagation();
    detail.event.preventDefault();
  }

  private onMove(detail: GestureDetail): void {
    this.el.nativeElement.style.left = Math.max(0, detail.currentX - detail.startX) + 'px';
    detail.event.stopPropagation();
    detail.event.preventDefault();
  }

  private onEnd(detail: GestureDetail): void {
    detail.event.stopPropagation();
    detail.event.preventDefault();
    this.el.nativeElement.style.left = '0px';
    if (detail.currentX - detail.startX >= this.horizontalGestureMinimum) {
      this.horizontalGesturePerformed.emit(true);
    }
  }
}
