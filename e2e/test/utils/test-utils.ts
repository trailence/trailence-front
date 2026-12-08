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

  public static async waitFor<T>(operation: () => Promise<T>, check: (result: T) => Promise<any>, trials = 30, delay = 500): Promise<T> {
    return await TestUtils.retry(async () => {
      const r = await operation();
      await check(r);
      return r;
    }, trials, delay);
  }

}
