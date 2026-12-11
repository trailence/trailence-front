import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { DonationGoalDto } from '@trailence/pages/donation/donation-goal';
import { HttpService } from '@trailence/services/http/http.service';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { ErrorService } from '@trailence/services/progress/error.service';
import { environment } from '@env/environment';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-donation-goals',
  templateUrl: './donation-goals.component.html',
  styleUrl: './donation-goals.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    IonFooter, IonToolbar, IonButtons, IonButton, IonIcon, IonLabel,
  ]
})
export class DonationGoalsComponent implements OnInit {

  constructor(
    public readonly i18n: I18nService,
    private readonly http: HttpService,
    private readonly errorService: ErrorService,
  ) {}

  goals?: DonationGoalDto[];

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.http.get<DonationGoalDto[]>(environment.apiBaseUrl + '/donation/v1/goals')
    .subscribe({
      next: list => this.setGoals(list),
      error: e => this.errorService.addNetworkError(e, 'admin.donations.error', []),
    });
  }

  setGoals(list: DonationGoalDto[]) {
    this.goals = list.map(goal => ({
      ...goal,
      amount: goal.amount / 100,
    } as DonationGoalDto)).sort((g1,g2) => g1.index - g2.index);
  }

  addGoal(): void {
    if (!this.goals) return;
    this.goals.push({
      index: this.goals.length + 1,
      type: '',
      amount: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  }

  save(): void {
    this.http.post<DonationGoalDto[]>(environment.apiBaseUrl + '/donation/v1/goals', this.goals!.map(
      g => ({...g, amount: Math.floor(g.amount * 100)} as DonationGoalDto)
    )).subscribe({
      next: list => this.setGoals(list),
      error: e => this.errorService.addNetworkError(e, 'admin.donations.error', []),
    });
  }

  moveUp(goal: DonationGoalDto): void {
    const index = this.goals!.indexOf(goal);
    this.goals!.splice(index, 1);
    this.goals!.splice(index - 1, 0, goal);
    for (let i = 0; i < this.goals!.length; ++i) this.goals![i].index = i + 1;
  }

  moveDown(goal: DonationGoalDto): void {
    const index = this.goals!.indexOf(goal);
    this.goals!.splice(index, 1);
    this.goals!.splice(index + 1, 0, goal);
    for (let i = 0; i < this.goals!.length; ++i) this.goals![i].index = i + 1;
  }

}
