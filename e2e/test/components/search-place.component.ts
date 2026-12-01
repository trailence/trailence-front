import { App } from '../app/app';
import { TestUtils } from '../utils/test-utils';
import { Component } from './component';
import { Key } from 'webdriverio';

export class SearchPlace extends Component {

  public async searchPlace(place: string) {
    const clearButton = this.getElement().$('ion-searchbar button.searchbar-clear-button');
    const currentPO = App.getPopoverContainer();
    if (await currentPO.isExisting()) {
      await browser.action('key').down(Key.Escape).pause(50).up(Key.Escape).perform();
      await App.waitNoPopover();
    }
    if (await clearButton.isDisplayed()) await clearButton.click();
    await this.getElement().$('ion-searchbar input').setValue(place);
    const popover = await TestUtils.retry(async () => {
      await browser.action('key').pause(50).down(Key.Enter).pause(50).up(Key.Enter).perform();
      return await App.waitPopover(5000);
    }, 2, 100);
    return popover.$('ion-list').$$('ion-item');
  }

}
