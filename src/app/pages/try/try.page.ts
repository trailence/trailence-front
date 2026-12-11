import { Component, OnChanges, SimpleChanges, ChangeDetectionStrategy, Injector } from '@angular/core';
import { AuthService } from '@trailence/services/auth/auth.service';

@Component({
  template: '',
  styles: '',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: []
})
export class TryPage implements OnChanges {

  constructor(
    private readonly injector: Injector,
    private readonly auth: AuthService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    this.tryApp();
  }

  ionViewWillEnter(): void {
    this.tryApp();
  }

  private tryApp(): void {
    this.auth.loginAnonymous();
    void import('@ionic/angular/nav-controller').then(m => this.injector.get(m.NavController).navigateRoot('/'));
  }

}
