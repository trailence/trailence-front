import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonRange } from '@ionic/angular/ion-range';
import { IonLabel } from '@ionic/angular/ion-label';

export interface NumericFilterValueEvent {
  valueMin: number;
  valueMax: number;
  min: number;
  max: number;
}

@Component({
    selector: 'app-filter-numeric',
    templateUrl: './filter-numeric.component.html',
    styleUrls: [],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonLabel, IonRange, FormsModule]
})
export class FilterNumericComponent {

  @Input() minValue!: number;
  @Input() maxValue!: number;
  @Input() valueFormatter!: (value: number) => string;
  @Input() step = 1;
  @Input() minValueLabel: string | null | undefined;
  @Input() maxValueLabel: string | null | undefined;

  @Input() selectedMinValue!: number;
  @Input() selectedMaxValue!: number;

  @Output() selectionChange = new EventEmitter<NumericFilterValueEvent>();

  fireValueChange($event: any): void {
    if (this.selectedMinValue === $event.lower && this.selectedMaxValue === $event.upper) return;
    this.selectedMinValue = $event.lower;
    this.selectedMaxValue = $event.upper;
    this.selectionChange.emit({
      valueMin: this.selectedMinValue,
      valueMax: this.selectedMaxValue,
      min: this.minValue,
      max: this.maxValue,
    })
  }

}
