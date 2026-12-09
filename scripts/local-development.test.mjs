import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('local room development keeps registry and state under the configured scratch directory',()=>{
  const {scripts}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  for(const name of ['dev:rooms','dev:pages:rooms']) {
    const command=scripts[name];
    assert.ok(!command.includes('/tmp/'),`${name} must not write to system /tmp`);
    assert.ok(command.includes('${TMPDIR:-$HOME/.hermes/cache/scratch}'),`${name} must honor TMPDIR with a safe fallback`);
    assert.ok(command.includes('WRANGLER_REGISTRY_PATH='));
    assert.ok(command.includes('--persist-to '));
    assert.ok(!command.includes('--remote'));
  }
});
