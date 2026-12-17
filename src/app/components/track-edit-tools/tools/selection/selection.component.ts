import { ChangeDetectorRef, Component, Input, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { TrackEditToolContext } from '../tool.interface';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { combineLatest, of, Subscription } from 'rxjs';
import { PointReference, RangeReference } from '@trailence/model/point-reference';
import { NgClass, NgTemplateOutlet } from '@angular/common';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonButton } from '@ionic/angular/ion-button';
import { IonItem } from '@ionic/angular/ion-item';
import { IonList } from '@ionic/angular/ion-list';
import { IonInput } from '@ionic/angular/ion-input';

@Component({
  templateUrl: './selection.component.html',
  styleUrl: './selection.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    IonList, IonItem, IonInput, IonButton, IonIcon,
    NgClass,
    NgTemplateOutlet,
  ]
})
export class SelectionComponent implements OnInit, OnDestroy {

  @Input() context!: TrackEditToolContext;
  @Input() onCreated!: (instance: SelectionComponent) => void;
  @Input() small = false;

  expanded = true;
  selection?: PointReference | RangeReference;
  point1?: PointReference;
  point2?: PointReference;

  private selectionSubscription?: Subscription;

  constructor(
    public readonly i18n: I18nService,
    private readonly changesDetector: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.expanded = !this.small;
    this.onCreated(this);
    this.selectionSubscription =
      combineLatest([this.context.selection.selection$, this.context.currentTrack$])
      .subscribe(([sel, track]) => {
        const selection = track && sel ? sel.find(s => s.track === track) : undefined;
        this.selection = selection;
        if (!track || !selection) {
          this.point1 = undefined;
          this.point2 = undefined;
        } else if (selection instanceof PointReference) {
          this.point1 = selection;
          this.point2 = undefined;
        } else {
          this.point1 = selection.start;
          this.point2 = selection.end;
        }
        this.changesDetector.detectChanges();
      });
  }

  ngOnDestroy(): void {
    this.context.removeTool(SelectionComponent);
    this.selectionSubscription?.unsubscribe();
  }

  // header

  toggleExpanded(): void {
    this.expanded = !this.expanded;
    this.changesDetector.detectChanges();
  }

  close(): void {
    this.context.selection.cancelSelection();
    this.context.refreshTools();
  }

  // selection

  extendSelection(): void {
    this.context.selection.extendingSelection = true;
    this.changesDetector.detectChanges();
  }

  // navigation

  canMoveBackward(point: PointReference): boolean {
    if (point.pointIndex === 0 && point.segmentIndex === 0) return false;
    if (point === this.point1) return true;
    const previousPoint = this.getPreviousPoint(point);
    if (previousPoint.pointIndex === this.point1?.pointIndex && previousPoint.segmentIndex === this.point1?.segmentIndex) return false;
    return true;
  }

  private getPreviousPoint(point: PointReference): PointReference {
    if (point.pointIndex === 0) {
      return new PointReference(point.track, point.segmentIndex - 1, point.track.segments[point.segmentIndex - 1].points.length - 1);
    }
    return new PointReference(point.track, point.segmentIndex, point.pointIndex - 1);
  }

  moveBackward(point: PointReference): void {
    const newPoint = this.getPreviousPoint(point);
    if (this.selection instanceof PointReference) {
      this.context.selection.selectPoint([newPoint]);
    } else if (point === this.point1) {
      this.context.selection.selectRange([new RangeReference(newPoint, this.point2!)]);
    } else if (newPoint.segmentIndex === this.point1!.segmentIndex && newPoint.pointIndex === this.point1!.pointIndex) {
      this.context.selection.selectPoint([newPoint]);
    } else {
      this.context.selection.selectRange([new RangeReference(this.point1!, newPoint)]);
    }
  }

  canMoveForward(point: PointReference): boolean {
    if (point.segmentIndex === point.track.segments.length - 1 && point.pointIndex === point.track.segments[point.segmentIndex].points.length - 1) return false;
    if (point === this.point2) return true;
    const nextPoint = this.getNextPoint(point);
    if (nextPoint.pointIndex === this.point2?.pointIndex && nextPoint.segmentIndex === this.point2?.segmentIndex) return false;
    return true;
  }

  private getNextPoint(point: PointReference): PointReference {
    if (point.pointIndex === point.track.segments[point.segmentIndex].points.length - 1) {
      return new PointReference(point.track, point.segmentIndex + 1, 0);
    }
    return new PointReference(point.track, point.segmentIndex, point.pointIndex + 1);
  }

  moveForward(point: PointReference): void {
    const newPoint = this.getNextPoint(point);
    if (this.selection instanceof PointReference) {
      this.context.selection.selectPoint([newPoint]);
    } else if (point === this.point2) {
      this.context.selection.selectRange([new RangeReference(this.point1!, newPoint)]);
    } else if (newPoint.segmentIndex === this.point2!.segmentIndex && newPoint.pointIndex === this.point2!.pointIndex) {
      this.context.selection.selectPoint([newPoint]);
    } else {
      this.context.selection.selectRange([new RangeReference(newPoint, this.point2!)]);
    }
  }

  // elevation

  elevationInputValue(meters?: number): string {
    if (meters === undefined) return '';
    let e = this.i18n.elevationInUserUnit(meters).toFixed(6);
    while (e.endsWith('0')) e = e.substring(0, e.length - 1);
    const last = e.at(-1);
    if (last && (last < '0' || last > '9')) e = e.substring(0, e.length - 1);
    return e;
  }

  setElevation(point: PointReference, ele: string | null | undefined): void {
    if (ele === null || ele === undefined) return;
    let e = Number.parseFloat(ele);
    if (Number.isNaN(e)) return;
    e = this.i18n.elevationInMetersFromUserUnit(e);
    this.context.modifyTrack(track => {
      track.segments[point.segmentIndex].points[point.pointIndex].ele = e;
      return of(true);
    }, true, true).subscribe();
  }

}
