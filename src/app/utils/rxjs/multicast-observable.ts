import { Observable, Subscriber, Subscription } from 'rxjs';
import { Arrays } from '../arrays';

export interface SubscribeOptions {
  ignoreComplete?: boolean;
}

export class MulticastObservable<T> {

  private _latest: {emitted: boolean, value: T | undefined, complete: boolean, error: any} = {emitted: false, value: undefined, complete: false, error: undefined};
  private readonly _observers: {subscriber: Subscriber<T>, options: SubscribeOptions}[] = [];
  private _subscription?: Subscription;

  constructor(
    private readonly create: () => Observable<T>,
    private readonly destroy: () => void,
  ) {}

  public asObservable(options?: SubscribeOptions): Observable<T> {
    return new Observable<T>(subscriber => {
      this.subscribe(subscriber, options ?? {});
      return () => this.unsubscribe(subscriber);
    });
  }

  public hasValue(): boolean { return this._latest.emitted; }
  public getLatest(): T | undefined { return this._latest.value; }

  public close(): void {
    this._latest = {emitted: false, value: undefined, complete: false, error: undefined};
    if (this._subscription) {
      this._subscription.unsubscribe();
      this._subscription = undefined;
      this.destroy();
    }
    const listeners = [...this._observers];
    this._observers.splice(0, this._observers.length);
    for (const listener of listeners) listener.subscriber.complete();
  }

  private subscribe(subscriber: Subscriber<T>, options: SubscribeOptions): void {
    this._observers.push({subscriber, options});
    if (!this._subscription) {
      this._subscription = this.create().subscribe({
        next: value => this.next(value),
        complete: () => this.complete(),
        error: e => this.error(e),
      });
    } else {
      if (this._latest.emitted) subscriber.next(this._latest.value!);
      if (this._latest.complete && !options.ignoreComplete) subscriber.complete();
      else if (this._latest.error) subscriber.error(this._latest.error);
    }
  }

  private unsubscribe(subscriber: Subscriber<T>): void {
    Arrays.removeFirstMatching(this._observers, o => o.subscriber === subscriber);
    if (this._observers.length === 0 && this._subscription) {
      this._subscription.unsubscribe();
      this._subscription = undefined;
      this._latest = {emitted: false, value: undefined, complete: false, error: undefined};
      this.destroy();
    }
  }

  private next(value: T): void {
    this._latest.emitted = true;
    this._latest.value = value;
    const listeners = [...this._observers];
    for (const listener of listeners) listener.subscriber.next(value);
  }

  private complete(): void {
    this._latest.complete = true;
    const listeners = [...this._observers];
    for (const listener of listeners) if (!listener.options.ignoreComplete) listener.subscriber.complete();
  }

  private error(e: any): void {
    this._latest.error = e ?? new Error(); // NOSONAR
    const listeners = [...this._observers];
    for (const listener of listeners) listener.subscriber.error(e);
  }

}
