import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import { homedir } from 'node:os';
const scratch=process.env.TMPDIR || join(homedir(),'.hermes/cache/scratch');
const state=join(scratch,`bingo-studio-e2e-${process.pid}`);
const quote=s=>`'${s.replaceAll("'","'\\''")}'`;
const baseURL='http://127.0.0.1:8838';
const env={...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_REGISTRY_PATH:join(state,'registry')};
export default defineConfig({
  projects:[
    {name:'chromium',use:{browserName:'chromium'}},
    {name:'firefox',testMatch:['**/solo-play.spec.js','**/saved-cards.spec.js','**/studio-layout.spec.js','**/mobile-editor.spec.js','**/edit-history.spec.js','**/room-table.spec.js','**/room-entry-validation.spec.js'],use:{browserName:'firefox'}}
  ],
  testDir:'./tests/e2e',workers:1,fullyParallel:false,retries:0,timeout:45000,
  expect:{timeout:7000},
  outputDir:'qa/rooms/e2e-artifacts',
  reporter:[['list'],['json',{outputFile:'qa/rooms/e2e-results.json'}]],
  use:{baseURL,viewport:{width:1280,height:1000},acceptDownloads:true,actionTimeout:10000,trace:'off',screenshot:'off',video:'off'},
  webServer:[
    {command:`npx wrangler dev --local --config worker/wrangler.local.jsonc --port 8837 --var ALLOWED_ORIGINS:${baseURL} --persist-to ${quote(join(state,'rooms'))}`,port:8837,env,reuseExistingServer:false,timeout:60000},
    {command:`npm run build && npx wrangler pages dev dist --port 8838 --binding ALLOWED_ORIGINS=${baseURL} --binding ALLOW_INSECURE_LOCAL=true --persist-to ${quote(join(state,'pages'))}`,url:baseURL,env,reuseExistingServer:false,timeout:60000}
  ]
});
