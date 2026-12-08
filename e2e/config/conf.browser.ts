import { TestArguments } from './arguments';

function chromeCaps(downloadPath: string, userDataPath: string, isCi: boolean) {
  return {
    browserName: 'chrome',
    'goog:chromeOptions': {
      args: [
        '--lang=en_US',
        '--disable-ipc-flooding-protection',
        //'--disk-cache-size=1',
        //'--aggressive-cache-discard',
        '--user-data-dir=' + userDataPath,
        '--hide-crash-restore-bubble',
        '--disable-updater-scheduler',
        '--no-first-run',
        '--enable-automation',
        '--disable-extensions',
        '--disable-crash-reporter',
        '--disable-actor-safety-checks',
        '--ignore-certificate-errors',
        ...(isCi ? [
          '--no-sandbox',
          '--disable-infobars',
          '--headless',
          '--disable-gpu',
          '--disable-background-networking',
          '--enable-features=NetworkService,NetworkServiceInProcess',
          '--disable-background-timer-throttling',
          '--disable-backgrounding-occluded-windows',
          '--disable-breakpad',
          '--disable-client-side-phishing-detection',
          '--disable-component-extensions-with-background-pages',
          '--disable-default-apps',
          '--disable-dev-shm-usage',
          // BlinkGenPropertyTrees disabled due to crbug.com/937609
          '--disable-features=TranslateUI,BlinkGenPropertyTrees',
          '--disable-hang-monitor',
          '--disable-popup-blocking',
          '--disable-prompt-on-repost',
          '--disable-renderer-backgrounding',
          '--disable-sync',
          '--force-color-profile=srgb',
          '--metrics-recording-only',
          '--password-store=basic',
          '--use-mock-keychain',
        ] : [])
      ],
      prefs: {
        "download.default_directory": downloadPath,
      }
    },
    'goog:loggingPrefs': {
      browser: "ALL",
    }
  };
}

function firefoxCaps(downloadPath: string, _: string, isCi: boolean) {
  return {
    browserName: 'firefox',
    webSocketUrl: true, // Required for browser.emulate() BiDi commands
    'moz:firefoxOptions': {
      args: [
        ...(isCi ? [
          '-headless'
        ] : []),
      ],
      "prefs": {
        "devtools.console.stdout.content": false,
        "browser.download.dir": downloadPath,
        "browser.download.folderList": 2,
        "browser.download.manager.showWhenStarting": false,
        "browser.helperApps.neverAsk.saveToDisk": "*/*",
        "permissions.default.geo": 1,
        'geo.enabled': true,
        'geo.prompt.testing': true,
        'geo.prompt.testing.allow': true,
        'dom.events.asyncClipboard.readText': true,
        'dom.events.asyncClipboard.clipboardItem': true,
        'dom.events.testing.asyncClipboard': true,
      }
    },
    'moz:debuggerAddress': true,
    'acceptInsecureCerts': true,
  };
}

function edgeCaps(downloadPath: string, userDataPath: string, isCi: boolean) {
  const chrome = chromeCaps(downloadPath, userDataPath, isCi);
  return {
    browserName: 'msedge',
    'ms:edgeOptions': {
      args: chrome['goog:chromeOptions'].args,
      prefs: chrome['goog:chromeOptions'].prefs,
    }
  };
}

export function browserConfig(args: TestArguments, downloadPath: string, userDataPath: string, isCi: boolean) {
  const baseUrl = isCi ? 'http://localhost:80' : (process.env.TRAILENCE_FRONT_HOSTNAME ? 'https://' + process.env.TRAILENCE_FRONT_HOSTNAME + ':8100' : 'http://localhost:8100');
  return {
    baseUrl,
    capabilities: [
      {
        ...(
          args.browser === 'chrome' ? chromeCaps(downloadPath, userDataPath, isCi) :
          args.browser === 'firefox' ? firefoxCaps(downloadPath, userDataPath, isCi) :
          edgeCaps(downloadPath, userDataPath, isCi)
        )
      }
    ],
  }
}
