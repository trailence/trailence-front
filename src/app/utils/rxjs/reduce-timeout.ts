import { Observable, OperatorFunction, SchedulerLike, Subscription, asyncScheduler } from 'rxjs';
import { executeSchedule } from 'rxjs/internal/util/executeSchedule';

export function reduceTimeout<T, V>(
  timeout: number,
  initialValue: () => V,
  aggregator: (current: V, value: T) => V,
  scheduler: SchedulerLike = asyncScheduler,
): OperatorFunction<T, V> {
  return source => new Observable(destination => {
    let activeTask: Subscription | undefined;
    let subscription: Subscription | undefined = undefined;
    let aggregated = initialValue();
    let hasValue = false;

    subscription = source.subscribe({
      next: value => {
        activeTask?.unsubscribe();
        aggregated = aggregator(aggregated, value);
        activeTask = executeSchedule(
          destination,
          scheduler,
          () => {
            activeTask = undefined;
            const v = aggregated;
            aggregated = initialValue();
            hasValue = false;
            destination.next(v);
          },
          timeout
        );
      },
      complete: () => {
        if (activeTask) {
          activeTask.unsubscribe();
          activeTask = undefined;
        }
        if (hasValue) destination.next(aggregated);
        destination.complete();
      },
      error: e => {
        if (activeTask) {
          activeTask.unsubscribe();
          activeTask = undefined;
        }
        if (hasValue) destination.next(aggregated);
        destination.error(e);
      },
    });
    return () => subscription?.unsubscribe();
  });
}
