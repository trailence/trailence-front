const originalFunctions = {
  getCurrentPosition: window.navigator.geolocation.getCurrentPosition,
  watchPosition: window.navigator.geolocation.watchPosition,
  clearWatch: window.navigator.geolocation.clearWatch,
};

export function emulateSingleGeolocation(location: GeolocationCoordinates) {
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
}

export function resetGeolocationEmulation(): void {
  window.navigator.geolocation.getCurrentPosition = originalFunctions.getCurrentPosition;
  window.navigator.geolocation.watchPosition = originalFunctions.watchPosition;
  window.navigator.geolocation.clearWatch = originalFunctions.clearWatch;
}
