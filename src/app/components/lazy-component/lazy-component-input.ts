import { Binding, ComponentRef, Type } from '@angular/core';

export interface LazyComponentInput<T> {
  load: () => Promise<{component: Type<T>, bindings: Binding[]}>,
  onCreate?: (ref: ComponentRef<T>) => Promise<any> | void;
  beforeDestroy?: (ref: ComponentRef<T>) => void;
}
