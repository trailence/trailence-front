export class TestUtils {

  public static retry<T>(operation: (trial: number) => Promise<T>, times: number, delay: number): Promise<T> {
    return TestUtils.retryInternal(operation, times, delay, 1);
  }

  private static retryInternal<T>(operation: (trial: number) => Promise<T>, times: number, delay: number, trial: number): Promise<T> {
    try {
      return operation(trial).catch(e => {
        console.log('retry failed', trial, e);
        if (trial >= times) return Promise.reject(e);
        return TestUtils.retryInternalIn(operation, times, delay, trial);
      });
    } catch (e) {
      if (trial >= times) return Promise.reject(e);
      console.log('retry failed', trial, e);
      return TestUtils.retryInternalIn(operation, times, delay, trial);
    }
  }

  private static retryInternalIn<T>(operation: (trial: number) => Promise<T>, times: number, delay: number, trial: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        TestUtils.retryInternal(operation, times, delay, trial + 1)
        .then(resolve).catch(reject);
      }, delay);
    });
  }

  public static async waitFor<T>(operation: (trial: number) => Promise<T>, check: (result: T, trial: number) => Promise<any>, trials = 30, delay = 500): Promise<T> {
    return await TestUtils.retry(async trial => {
      const r = await operation(trial);
      await check(r, trial);
      return r;
    }, trials, delay);
  }

  public static sameContent<T>(array1: T[], array2: T[], comparator: (element1: T, element2: T) => boolean = (e1, e2) => e1 === e2): boolean {
    if (array1.length !== array2.length) return false;
    const remaining2 = [...array2];
    for (const element1 of array1) {
      const index = this.indexOf(remaining2, element1, comparator);
      if (index < 0) return false;
      remaining2.splice(index, 1);
    }
    return true;
  }
  public static indexOf<T>(array: T[], element: T, comparator: (element1: T, element2: T) => boolean = (e1, e2) => e1 === e2): number {
    for (let index = 0; index < array.length; ++index) {
      if (comparator(element, array[index])) return index;
    }
    return -1;
  }

}
