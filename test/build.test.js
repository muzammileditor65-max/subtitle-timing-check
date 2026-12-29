'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { Script } = require('node:vm');
const bundle = require('../scripts/build');
const { analyze } = require('../src/timing');

test('offline page embeds the engine, app and style with no remote assets', () => {
  const page = bundle();
  assert.doesNotMatch(page, /<(?:script|link)\b[^>]*(?:src|href)=/i);
  assert.match(page, /connect-src 'none'/);
  assert.match(page, /<style>[\s\S]*\.track/);
  assert.match(page, /हिन्दी/);
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 2);
  for (const [, body] of scripts) assert.doesNotThrow(() => new Script(body));
  const ids = [...page.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of page.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(id), id);
});

test('documented examples reproduce the two intended findings and clean case', () => {
  const example = name => analyze(readFileSync(join(__dirname, '../examples', name), 'utf8'));
  assert.deepEqual(example('station.srt').issues.map(i => [i.index, i.code]), [[3, 'overlap'], [4, 'short']]);
  assert.deepEqual(example('clean.vtt').issues, []);
});
