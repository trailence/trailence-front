export async function emulateSingleGeolocation(location: GeolocationCoordinates) {
  await browser.execute(location => {
    if (!(window as any)._originalGeolocation) {
      (window as any)._originalGeolocation = {
        getCurrentPosition: window.navigator.geolocation.getCurrentPosition,
        watchPosition: window.navigator.geolocation.watchPosition,
        clearWatch: window.navigator.geolocation.clearWatch,
      };
    }
    window.navigator.geolocation.getCurrentPosition = function(success, _) {
      setTimeout(() => {
        success({coords: location, timestamp: Date.now(), toJSON: () => {}});
      }, 100);
    };
    let id = 1;
    const watchers = new Map<number, {success: PositionCallback, error?: PositionErrorCallback | null, interval: any}>();
    window.navigator.geolocation.watchPosition = function(success, error, options) {
      const watcher = id++;
      const interval = setInterval(() => {
        success({coords: location, timestamp: Date.now(), toJSON: () => {}});
      }, 1000);
      watchers.set(id, {success, error, interval});
      return watcher;
    };
    window.navigator.geolocation.clearWatch = function(watchId: number) {
      const watcher = watchers.get(watchId);
      watchers.delete(watchId);
      if (watcher) {
        clearInterval(watcher.interval);
      }
    }
  }, location);
}

export async function resetGeolocationEmulation() {
  await browser.execute(() => {
    const original = (window as any)._originalGeolocation;
    if (!original) return;
    window.navigator.geolocation.getCurrentPosition = original.getCurrentPosition;
    window.navigator.geolocation.watchPosition = original.watchPosition;
    window.navigator.geolocation.clearWatch = original.clearWatch;
  });
}
