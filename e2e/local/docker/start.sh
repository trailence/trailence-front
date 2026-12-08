#!/bin/sh
cd /trailence
# npm i --no-audit && ionic serve --no-open --host=0.0.0.0 -- --proxy-config e2e/proxy.conf.json --poll=20000 --hmr=false
npm i --no-audit && /usr/local/bin/node node_modules/@angular/cli/bin/ng.js run app:serve --host=0.0.0.0 --port=8100 --proxy-config e2e/proxy.conf.json --poll=20000 --hmr=false
