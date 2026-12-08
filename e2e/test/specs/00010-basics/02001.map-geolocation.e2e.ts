import { App } from '../../app/app';
import { TrailsPage } from '../../app/pages/trails-page';
import { emulateSingleGeolocation, resetGeolocationEmulation } from '../../utils/geolocation-emulate';

describe('Locate me on map', () => {

  let myTrailsPage: TrailsPage;

  it('Emulate geolocation and login', async () => {
    App.init();
    myTrailsPage = await App.startLoginIfNeeded();
    await browser.waitUntil(() => myTrailsPage.header.getTitle().then(title => title === 'My trails'));
  });

  it('Locate me', async () => {
    await emulateSingleGeolocation({latitude: 9.157015, longitude: 124.669407, accuracy: 100, altitude: 140, altitudeAccuracy: 50});
    const map = await myTrailsPage.trailsAndMap.openMap();
    await map.waitReady();
    await browser.waitUntil(() => map.getGeolocationMarker().isDisplayed().then(d => !d));
    expect(await map.hasCenterOnGeolocation()).toBeFalse();
    await map.toggleGeolocation();
    await browser.waitUntil(() => map.getGeolocationMarker().isDisplayed());
    expect(await map.hasCenterOnGeolocation()).toBeTrue();
    await map.centerOnGeolocation();
    await map.toggleGeolocation();
    await browser.waitUntil(() => map.getGeolocationMarker().isDisplayed().then(d => !d));
    expect(await map.hasCenterOnGeolocation()).toBeFalse();
    await resetGeolocationEmulation();
  });

  it('End', async () => {
    await App.end();
  });

});
