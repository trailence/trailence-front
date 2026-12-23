import { App } from '../../app/app';
import { TrailsPage } from '../../app/pages/trails-page';
import { ModalComponent } from '../../components/modal';
import { TrailsList } from '../../components/trails-list.component';
import { Key } from 'webdriverio'
import { TestUtils } from '../../utils/test-utils';

describe('Import data from Visorando', () => {

  let collectionPage: TrailsPage;

  it('Login, create a collection', async () => {
    App.init();
    await App.startLoginIfNeeded();
    const menu = await App.openMenu();
    collectionPage = await menu.addCollection('Visorando');
  });

  const hautMontetName = 'Le Haut Montet';
  const hautMontetDescription = 'Belle boucle au départ de Caussols, qui mène dans un premier temps au sommet du Montet et ensuite à celui du Haut Montet. Paysages magnifiques et variés, vues exceptionnelles.';
  const hautMontetWayPoint1Name = 'Parking Caussols';
  const hautMontetWayPoint1Description = 'Traversez au rond-point et prenez à droite puis à gauche pour se diriger vers le parking de l\'école et de la mairie.';
  const hautMontetLocation = 'Caussols';

  it('Import GPX from Visorando', async () => {
    const trailsList = await collectionPage.trailsAndMap.openTrailsList();
    await trailsList.importFile('./test/assets/visorando-le-haut-montet.gpx');
    const modal = new ModalComponent(await App.waitModal());
    expect(await modal.getTitle()).toBe('Import data');
    await (await modal.getFooterButtonWithText('Yes')).click();
    await modal.notDisplayed();
    await App.waitNoProgress();

    const trailPage = await trailsList.openTrailByName(hautMontetName);
    const description = await trailPage.trailComponent.getDescription();
    expect(description).toBe(hautMontetDescription);
    const waypoints = await TestUtils.retry(async () => {
      const wp = await trailPage.trailComponent.getWayPoints(1);
      if (wp.length === 0 || wp[0].description === '') throw new Error()
      return wp;
    }, 2, 500);
    expect(waypoints[0].name).toBe(hautMontetWayPoint1Name);
    expect(waypoints[0].description).toBe(hautMontetWayPoint1Description);
    const location = await trailPage.trailComponent.getLocation();
    expect(location).toBe(hautMontetLocation);
    const photos = await trailPage.trailComponent.openPhotos();
    const photosInfos = await photos.collectPhotosInfos();
    if (!photosInfos.has('Station Radar')) throw new Error('Expected photo not found: ' + photosInfos);
    if (!photosInfos.has('Prairies et Rocaille')) throw new Error('Expected photo not found: ' + photosInfos);

    await (await trailPage.header.openActionsMenu()).clickItemWithText('Delete');
    await (await App.waitAlert()).clickButtonWithRole('danger');

    collectionPage = new TrailsPage();
    await collectionPage.waitDisplayed();
    await App.waitNoProgress();
    await browser.waitUntil(() => collectionPage.trailsAndMap.openTrailsList().then(list => list.items.length).then(nb => nb === 0), {timeout: 10000});
  });

  it('Import trail from URL', async () => {
    const list = await collectionPage.trailsAndMap.openTrailsList();
    const modal = await list.openImportModal();
    await modal.urlInput.setValue('https://www.visorando.com/randonnee-le-haut-montet-2/');
    await modal.importFromUrl('Visorando');

    const trail = await list.waitTrail(hautMontetName);
    expect(await trail.getTrailMetadata('location')).toBe(hautMontetLocation);
    await trail.expectPhotos();
    await trail.delete();
    await browser.waitUntil(() => list.items.length.then(nb => nb === 0), { timeout: 5000 });
  });

  let list: TrailsList;
  it('Import trails from user page', async () => {
    list = await collectionPage.trailsAndMap.openTrailsList();
    const modal = await list.openImportModal();
    await modal.urlInput.setValue('https://www.visorando.com/page-jean-paul-m3/');
    await modal.importFromUrl('Visorando');
    try { await App.waitNoProgress(); } catch (e) {}
  });

  let ready = false;

  it('Check trails are there', async () => {
    await browser.waitUntil(() => list.items.length.then(l => l > 5));
    expect(await list.items.length).toBeGreaterThan(5);
    await list.waitTrail('Circuit des balcons des Gorges de Daluis');
    await list.waitTrail('Cime du Mont Meras');
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait for everything to finish', async () => {
    if (ready) return;
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait again for everything to finish', async () => {
    if (ready) return;
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait again again for everything to finish', async () => {
    if (ready) return;
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait again again again for everything to finish', async () => {
    if (ready) return;
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait again again again again for everything to finish', async () => {
    if (ready) return;
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait again again again again again for everything to finish', async () => {
    if (ready) return;
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait again again again again again again for everything to finish', async () => {
    if (ready) return;
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait again again again again again again again for everything to finish', async () => {
    if (ready) return;
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  ready = false;
  it('Remove all imported trails', async () => {
    await App.waitNoProgress();
    await list.selectAllCheckbox.setSelected(true);
    await list.selectionMenu('Delete');
    await (await App.waitAlert()).clickButtonWithRole('danger');
    try { await App.waitNoProgress(); ready = true; } catch (e) {}
  });

  it('Wait for trails to be deleted', async () => {
    if (!ready)
      await App.waitNoProgress();
  });

  it('Import from clipboard', async () => {
    let modal = await list.openImportModal();

    try { await browser.setPermissions({name: 'clipboard-read'}, 'granted'); }
    catch (e) {} // firefox does not support it

    await browser.action('key').down(Key.Ctrl).down('a').up('a').down('c').up('c').up(Key.Ctrl).perform();

    await modal.fromClipboardButton.click();
    expect(await modal.getClipboardMessage()).toBe('No trail found in the clipboard');

    await browser.newWindow('https://www.visorando.com/randonnee-le-haut-montet-2/', { type: 'tab' });
    try {
      await browser.waitUntil(() => browser.$('h2=Photos').isExisting().then(ok => ok ? true : browser.$('h2#photos-gallery').isExisting()));
    } catch (e) {
      console.log('visorando html: ' + await browser.getPageSource());
      throw e;
    }
    await browser.action('key').down(Key.Ctrl).down('a').up('a').down('c').up('c').up(Key.Ctrl).perform();
    await browser.closeWindow();
    let handles = await browser.getWindowHandles();
    await browser.switchToWindow(handles[handles.length - 1]);

    await modal.fromClipboardButton.click();
    await modal.waitNotDisplayed();

    let trail = await list.waitTrail(hautMontetName);
    expect(await trail.getTrailMetadata('location')).toBe(hautMontetLocation);
    await trail.expectPhotos();
    await trail.delete();
    expect(await list.items.length).toBe(0);


    await browser.newWindow('https://www.visorando.com/page-ggpolice/', { type: 'tab' });
    await browser.waitUntil(() => browser.$('h2=Ses circuits de randonnée').isExisting());
    await browser.action('key').down(Key.Ctrl).down('a').up('a').down('c').up('c').up(Key.Ctrl).perform();
    await browser.closeWindow();
    handles = await browser.getWindowHandles();
    await browser.switchToWindow(handles[handles.length - 1]);

    modal = await list.openImportModal();
    await modal.fromClipboardButton.click();
    await modal.waitNotDisplayed();

    trail = await list.waitTrail(hautMontetName);
    expect(await trail.getTrailMetadata('location')).toBe(hautMontetLocation);
    await trail.expectPhotos();
    await list.selectAllCheckbox.setSelected(true);
    await list.selectionMenu('Delete');
    await (await App.waitAlert()).clickButtonWithRole('danger');
    await browser.waitUntil(() => list.items.length.then(nb => nb === 0));
  });

  it('Import with unknown URL', async () => {
    const modal = await list.openImportModal();
    await modal.urlInput.setValue('https://www.google.com');
    expect((await modal.getUrlMessage()).trim()).toBe('No supported source matches this URL');
    await (await modal.getFooterButtonWithText('Cancel')).click();
    await modal.waitNotDisplayed();
  });

  it('Import with page not containing trail', async () => {
    const list = await collectionPage.trailsAndMap.openTrailsList();
    const modal = await list.openImportModal();
    await modal.urlInput.setValue('https://www.visorando.com/inscription-visorando.html');
    await modal.importFromUrl('Visorando', true);
    await browser.waitUntil(() => modal.getUrlMessage().then(s => s === 'The trail could not be retrieved correctly'));
    await modal.urlInput.setValue('');
    await (await modal.getFooterButtonWithText('Cancel')).click();
    await modal.waitNotDisplayed();
  });

  it('Delete collection and synchronize', async () => {
    await (await collectionPage.header.openActionsMenu()).clickItemWithText('Delete');
    await (await App.waitAlert()).clickButtonWithRole('danger');
    await App.waitNoProgress();
    await App.synchronize();
  });

  it('End', async () => await App.end());
});
