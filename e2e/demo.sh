#!/bin/bash

echo Cleaning...
rm -rf ./output || true
mkdir ./output
rm -rf ./tmp-data || true
mkdir ./tmp-data

cp ../src/app/services/i18n/available-locales.ts ./test/demo/available-locales.ts
cp ../scripts/utils/fastlane.ts ./test/demo/fastlane.ts

echo "Creating user if needed..."
node --import=tsx ./scripts/init_demo.ts --trailence-username=demo@trailence.org --trailence-password=thisisdemo --trailence-init-username=$TRAILENCE_INIT_USER --trailence-init-password=$TRAILENCE_INIT_PASSWORD

echo "Launching demo..."
npm run demo $@

echo "Next step: check screen shots, then npm run deploy_demo (update ssVersion in deploy_demo.ts if needed)"
