import { Component, ComponentRef, Input, OnChanges, OnDestroy, ViewContainerRef } from '@angular/core';
import { LazyComponentInput } from './lazy-component-input';

@Component({
  selector: 'app-lazy-component',
  template: ``,
  imports: []
})
export class LazyComponent implements OnChanges, OnDestroy {
  @Input() input!: LazyComponentInput<any>;

  constructor(
    private readonly view: ViewContainerRef,
  ) {}

  private _instance?: ComponentRef<any>;

  ngOnChanges(): void {
    void this.update();
  }

  private async update() {
    if (this._instance) return;
    const loaded = await this.input.load();
    this._instance = this.view.createComponent(loaded.component, {bindings: loaded.bindings});
    if (this.input.onCreate)
      await this.input.onCreate(this._instance);
  }

  ngOnDestroy(): void {
    if (this._instance) {
      this.input.beforeDestroy?.(this._instance);
      this._instance.destroy();
      this._instance = undefined;
    }
  }
}
