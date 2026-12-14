import { App } from '../../app/app';
import { TrailPage } from '../../app/pages/trail-page';
import { EditTools } from '../../components/edit-tools.component';
import { MapComponent } from '../../components/map.component';
import { ChainablePromiseElement, Origin} from 'webdriverio';
import { TestUtils } from '../../utils/test-utils';
import { TrailsPage } from '../../app/pages/trails-page';

describe('Edit tools', () => {

  let trailPage: TrailPage;
  let map: MapComponent;
  let tools: EditTools;
  let details: ChainablePromiseElement;

  it('Login, import gpx, open edit tools', async () => {
    App.init();
    const myTrailsPage = await App.startLoginIfNeeded();
    const trailsList = await myTrailsPage.trailsAndMap.openTrailsList();
    await trailsList.importFile('./test/assets/gpx-001.gpx');
    const trail = await trailsList.waitTrail('Randonnée du 05/06/2023 à 08:58');
    expect(trail).toBeDefined();
    trailPage = await trailsList.openTrail(trail);
    details = await trailPage.trailComponent.openDetails();
    map = await trailPage.trailComponent.openMap();
    if ((await map.getZoom()) < 13) await map.zoomTo(13);
    tools = await trailPage.trailComponent.openEditTools();
  });

  const selectPathPointAtPercent = async (percent: number) => {
    return await TestUtils.retry(async trial => {
      const path = await TestUtils.retry(async () => {
        const elements = map.getPathsWithClass('track-path');
        const nb = await elements.length;
        if (nb === 0) throw Error('Cannot find track path');
        return elements[(trial - 1) % nb];
      }, 3, 100);
      const point = await browser.execute((p, pc) => {
        const length = (p as any).getTotalLength();
        if (length === 0) return {x: 0, y: 0, length};
        const pt = (p as any).getPointAtLength(Math.floor(length * (pc / 100)));
        let svg = p.parentElement;
        while (svg && svg.nodeName.toLowerCase() !== 'svg') svg = svg.parentElement;
        let x = pt.x;
        let y = pt.y;
        if (svg) {
          const svgRect = svg.getBoundingClientRect();
          const svgView = (svg as any).viewBox.baseVal;
          x = x - svgView.x + svgRect.x;
          y = y - svgView.y + svgRect.y;

        }
        return {x, y, length};
      }, path, percent + trial);
      if (point.length === 0) throw new Error('Path is empty');
      const mapPos = await map.getMapPosition();
      const pos = {x: Math.floor(mapPos.x + point.x), y: Math.floor(mapPos.y + point.y)};
      await browser.action('pointer').move({...pos, origin: 'viewport'}).pause(10).down().pause(10).up().perform();
      return await tools.waitSelectionTool(2000);
    }, 6, 1000);
  };

  const selectWayPoint = async (text: string) => {
    const anchor = await map.getMarkersImgWithClass('waypoint-' + text)[0].getElement();
    const pos = await map.getPathPosition(anchor);
    await browser.action('pointer').move({x: Math.floor(pos.x) + 20, y: Math.floor(pos.y) + 20, origin: 'viewport'}).pause(10).down().pause(10).up().perform();
    return await tools.waitSelectionTool();
  };

  it('Add and remove a waypoint', async () => {
    details = await trailPage.trailComponent.openWayPoints();
    await browser.waitUntil(() => details.$$('app-waypoint').length.then(nb => nb === 2));
    map = await trailPage.trailComponent.openMap();
    await map.fitBounds();

    await selectPathPointAtPercent(30);
    await tools.createWayPoint();
    await browser.pause(1000);

    await TestUtils.retry(async (trial) => {
      if (trial > 1) {
        map = await trailPage.trailComponent.openMap(true);
        await map.fitBounds();
      }
      await selectPathPointAtPercent(40 + (trial - 1) * 5);
      await tools.createWayPoint();
      await browser.pause(1000);
    }, 5, 100);

    await selectWayPoint('1');
    await tools.removeWayPoint();
    await browser.pause(1000);

    details = await trailPage.trailComponent.openWayPoints();
    await browser.waitUntil(() => details.$$('app-waypoint').length.then(nb => nb === 3));
    map = await trailPage.trailComponent.openMap();
  });

  it('Undo', async () => {
    await tools.undo();
    await tools.undo();
    await tools.undo();
    details = await trailPage.trailComponent.openWayPoints();
    await browser.waitUntil(() => details.$$('app-waypoint').length.then(nb => nb === 2));
    map = await trailPage.trailComponent.openMap();
  });

  it('Keep a small slice, then undo', async () => {
    let selectionTool = await selectPathPointAtPercent(40);
    await selectionTool.goToNextPoint();
    await selectionTool.goToNextPoint();
    await tools.removePointsAfter();
    selectionTool = await selectPathPointAtPercent(30);
    await selectionTool.goToPreviousPoint();
    await tools.removePointsBefore()
    details = await trailPage.trailComponent.openDetails();
    const d1 = await trailPage.trailComponent.getMetadataValueByTitle('Distance', true);
    const d2 = await trailPage.trailComponent.getMetadataValueByTitle('Distance', false);
    if (d1.indexOf('mi') > 0 && d2.indexOf('mi') > 0) {
      const v1 = parseInt(d1.replace('.', ''));
      const v2 = parseInt(d2.replace('.', ''));
      if (v1 <= v2 || isNaN(v1) || isNaN(v2))
        throw Error('Expect distance ' + d1 + ' to be greater than ' + d2 + ' (' + v1 + ' > ' + v2 + ')');
    }
    map = await trailPage.trailComponent.openMap();
    await tools.undo();
    await tools.undo();
  });

  it('Select range, delete it, then undo', async () => {
    await TestUtils.retry(async () => {
      await browser.action('pointer').move({x: 1, y: 1, origin: 'viewport'}).pause(100).down().pause(100).up().perform();
      let selectionTool = await selectPathPointAtPercent(30);
      await selectionTool.extendSelection();
      await selectPathPointAtPercent(40);
      await tools.removeSelectedRangeAndReconnect();
    }, 3, 1000);
    details = await trailPage.trailComponent.openDetails();
    const d1 = await trailPage.trailComponent.getMetadataValueByTitle('Distance', true);
    const d2 = await trailPage.trailComponent.getMetadataValueByTitle('Distance', false);
    expect(parseInt(d1.replace('.',''))).toBeGreaterThan(parseInt(d2.replace('.','')));
    map = await trailPage.trailComponent.openMap();
    await tools.undo();
  });

  it('Select from elevation graph, then remove', async () => {
    const graph = await trailPage.trailComponent.showElevationGraph();
    await TestUtils.retry(async (trial) => {
      let origin: WebdriverIO.Element | Origin;
      let pos: {x: number, y: number};
      if (trial < 4) {
        origin = await graph.getElement().$('canvas').getElement();
        pos = {x: 0, y: 0};
      } else {
        origin = 'viewport';
        pos = await graph.getElement().$('canvas').getLocation();
      }
      const start = 75;
      const end = 125;
      // select a range on graph
      let action;
      if ((trial % 2) === 1) {
        action = browser.action('pointer')
          .move({x: pos.x + start, y: pos.y + 25, origin})
          .pause(10 * trial)
          .down()
          .pause(10 * trial)
          .move({x: pos.x + end, y: pos.y + 25, origin})
          .pause(10 * trial)
          .up()
          .pause(10);
      } else {
        action = browser.action('pointer', {parameters: {pointerType: trial < 6 ? 'mouse' : 'touch'}})
          .move({duration: 0, x: pos.x + start, y: pos.y + 25 + trial, origin})
          .pause(10 * trial)
          .down()
          .pause(250);
        for (let i = start + 5; i <= end; i += 5)
          action = action.move({duration: 10 + trial, x: pos.x + i, y: pos.y + 25 + trial, origin});
        action = action
          .pause(250)
          .up()
          .pause(250);
      }
      await action.perform();
      // zoom button should be displayed
      await browser.waitUntil(() => graph.zoomButton.isDisplayed(), {timeout: 2500});
    }, 10, 100);
    await tools.waitSelectionTool();
    await tools.removeSelectedRangeAndReconnect();
    await tools.undo();

    // select a point on graph
    await TestUtils.retry(async () => {
      await browser.action('pointer')
        .move({x: 50, y: 25, origin: await (await trailPage.trailComponent.showElevationGraph()).getElement().$('canvas').getElement()})
        .pause(10)
        .down()
        .pause(10)
        .up()
        .perform();
    }, 2, 1000);
    await tools.waitSelectionTool();
    await tools.removeSelectedPointAndReconnect();
    await tools.undo();

    await map.fitBounds();
    await browser.pause(1000); // wait for zoom animation to end
  });

  it('Change elevation from selected point, then remove unprobable elevation', async () => {
    let selectionTool = await selectPathPointAtPercent(35);
    const valueBefore = await selectionTool.getElevation();
    await selectionTool.setElevation(500);
    const valueAfter = await selectionTool.getElevation();
    details = await trailPage.trailComponent.openDetails();
    const expectDiff = Math.abs(parseFloat(valueAfter) - parseFloat(valueBefore));
    const ascent1 = (await trailPage.trailComponent.getMetadataValueByTitle('Ascent', true)).replace(',','').replace('+','').trim();
    const ascent2 = (await trailPage.trailComponent.getMetadataValueByTitle('Ascent', false)).replace(',','').replace('+','').trim();
    const diff = Math.abs(parseFloat(ascent1) - parseFloat(ascent2));
    expect(diff).withContext('Ascent before ' + ascent1 + ' (' + valueBefore + '), after ' + ascent2 + ' (500)').toBeLessThanOrEqual(expectDiff + 1);
    map = await trailPage.trailComponent.openMap();
    // unselect
    const pos = await map.getMapPosition();
    await browser.action('pointer').move({x: Math.floor(pos.x + 1), y: Math.floor(pos.y + 1), origin: 'viewport'}).pause(100).down().pause(10).up().perform();
    await browser.waitUntil(() =>tools.isSelectionTool().then(d => !d));

    // remove unprobable elevation
    await tools.removeUnprobableElevations();
    details = await trailPage.trailComponent.openDetails();
    const ascent3 = (await trailPage.trailComponent.getMetadataValueByTitle('Ascent', false)).replace(',','').replace('+','').trim();
    const diff2 = Math.abs(parseFloat(ascent1) - parseFloat(ascent3));
    expect(diff2).withContext('Ascent before ' + ascent1 + ' (' + valueBefore + '), after ' + ascent3).toBeLessThanOrEqual(5);
    map = await trailPage.trailComponent.openMap();

    while (await tools.canUndo())
      await tools.undo();
  });

  it('Join departure and arrival, then undo', async () => {
    expect(await tools.canJoinArrivalToDeparture()).toBeTrue();
    await tools.joinArrivalToDeparture();
    await browser.pause(500);
    expect(await tools.canJoinArrivalToDeparture()).toBeFalse();
    await tools.undo();
    await browser.pause(500);
    expect(await tools.canJoinArrivalToDeparture()).toBeTrue();
    expect(await tools.canJoinDepartureToArrival()).toBeTrue();
    await tools.joinDepartureToArrival();
    await browser.pause(500);
    expect(await tools.canJoinDepartureToArrival()).toBeFalse();
    await tools.undo();
    await browser.pause(500);
    expect(await tools.canJoinDepartureToArrival()).toBeTrue();
    while (await tools.canUndo())
      await tools.undo();
  });

  it('Back to original track', async () => {
    details = await trailPage.trailComponent.openDetails();
    const ascent1 = (await trailPage.trailComponent.getMetadataValueByTitle('Ascent', true)).replace(',','').replace('+','').trim();
    map = await trailPage.trailComponent.openMap();
    await tools.backToOriginalTrack();
    details = await trailPage.trailComponent.openDetails();
    const ascent2 = (await trailPage.trailComponent.getMetadataValueByTitle('Ascent', true)).replace(',','').replace('+','').trim();
    map = await trailPage.trailComponent.openMap();
    await tools.undo();
    details = await trailPage.trailComponent.openDetails();
    const ascent3 = (await trailPage.trailComponent.getMetadataValueByTitle('Ascent', true)).replace(',','').replace('+','').trim();
    expect(parseInt(ascent2)).toBeGreaterThan(parseInt(ascent1));
    expect(ascent3).toBe(ascent1);
    map = await trailPage.trailComponent.openMap();
    while (await tools.canUndo())
      await tools.undo();
  });

  it('Apply elevation threshold', async () => {
    const modal = await tools.openElevationThreshold();
    await modal.threshold.setValue(50);
    await modal.distance.setValue(1080);
    await (await modal.getFooterButtonWithColor('success')).click();
    await modal.waitNotDisplayed();
    await tools.undo();
    while (await tools.canUndo())
      await tools.undo();
  });

  it('Close edit tools, delete trail', async () => {
    await tools.close();
    const menu = await trailPage.header.openActionsMenu();
    await menu.clickItemWithText('Delete');
    await (await App.waitAlert()).clickButtonWithRole('danger');
    await new TrailsPage().waitDisplayed();
  });

  it('End', async () => await App.end());
});
