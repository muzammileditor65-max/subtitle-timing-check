'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { version } = require('../package.json');
const cli = path.join(__dirname, '..', 'bin', 'cuecheck.js');

const clean = '\uFEFF1\r\n00:00:01,000 --> 00:00:03,000\r\nनमस्ते!\r\n';
const brief = 'WEBVTT\n\n00:01.100 --> 00:01.500\nHello\n';

function sandbox(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'cuecheck-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const local = name => path.join(cwd, name);
  const write = (name, bytes) => fs.writeFileSync(local(name), bytes);
  const run = (...args) => {
    const runResult = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
    if (runResult.error) throw runResult.error;
    assert.equal(runResult.signal, null, runResult.stderr);
    return runResult;
  };
  write('film clip.srt', clean);
  write('brief.vtt', brief);
  return { local, write, run };
}

test('CLI prints help and package version', t => {
  const { run } = sandbox(t);
  const help = run('--help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--shift/);
  assert.equal(run('--version').stdout.trim(), version);
});

test('CLI accepts names with spaces and leading hyphens', t => {
  const { write, run } = sandbox(t);
  write('--json', clean);
  const result = run('film clip.srt', '--', '--json');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /film clip\.srt/);
  assert.match(result.stdout, /--json/);
});

test('CLI reports all files as JSON without printing caption bodies', t => {
  const { run } = sandbox(t);
  const result = run('film clip.srt', '--json', 'brief.vtt');
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr, '');
  assert.doesNotMatch(result.stdout, /नमस्ते|Hello/);
  const { results, errors } = JSON.parse(result.stdout);
  assert.deepEqual(errors, []);
  assert.equal(results.length, 2);
  assert.deepEqual(results[0], { file: 'film clip.srt', format: 'srt', cueCount: 1, issues: [] });
  assert.equal(results[1].issues[0].code, 'short');
  assert.equal(results[1].issues[0].line, 3);
});

test('CLI honors quality thresholds and displays useful line numbers', t => {
  const { run } = sandbox(t);
  assert.equal(run('brief.vtt', '--min-ms', '0', '--max-cps', '0').status, 0);
  const strict = run('film clip.srt', '--max-ms', '1000', '--max-cps', '0.5');
  assert.equal(strict.status, 1);
  assert.match(strict.stdout, /Line 2.*\[long\]/);
  assert.match(strict.stdout, /\[speed\]/);
});

test('CLI distinguishes file errors from findings and keeps processing', t => {
  const { write, run } = sandbox(t);
  write('bad.srt', Buffer.from([0xc3, 0x28]));
  const result = run('--json', 'absent.srt', 'bad.srt', 'brief.vtt');
  assert.equal(result.status, 2);
  assert.equal(result.stderr, '');
  const { errors, results } = JSON.parse(result.stdout);
  assert.deepEqual(errors.map(e => e.file), ['absent.srt', 'bad.srt']);
  assert.match(errors[1].message, /UTF-8/);
  assert.equal(results[0].file, 'brief.vtt');
});

test('CLI preserves the input, BOM, text and line endings when shifting', t => {
  const { local, run } = sandbox(t);
  const result = run('film clip.srt', '--shift', '-1000', '--out', 'new.srt', '--json');
  assert.equal(result.status, 0, result.stderr);
  const [entry] = JSON.parse(result.stdout).results;
  assert.equal(entry.output, 'new.srt');
  assert.equal(entry.shiftMs, -1000);
  assert.equal(fs.readFileSync(local('new.srt'), 'utf8'),
    clean.replace('01,000', '00,000').replace('03,000', '02,000'));
  assert.equal(fs.readFileSync(local('film clip.srt'), 'utf8'), clean);
});

test('CLI writes a valid shift with non-fatal reading warnings and exits 0', t => {
  const { local, run } = sandbox(t);
  const result = run('--shift', '+200', 'brief.vtt', '--out', 'copy.vtt');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\[short\]/);
  assert.match(fs.readFileSync(local('copy.vtt'), 'utf8'), /01\.300 --> 00:01\.700/);
});

test('CLI refuses invalid shifts and never overwrites an existing file', t => {
  const { local, write, run } = sandbox(t);
  write('broken.srt', '1\nnot a timestamp\nText\n');
  for (const input of ['film clip.srt', 'broken.srt']) {
    const result = run(input, '--shift', '-1001', '--out', 'new.srt');
    assert.equal(result.status, 2);
    assert.equal(fs.existsSync(local('new.srt')), false);
  }
  const same = run('film clip.srt', '--shift', '1000', '--out', 'film clip.srt');
  assert.equal(same.status, 2);
  assert.match(same.stderr, /already exists/);
  assert.equal(fs.readFileSync(local('film clip.srt'), 'utf8'), clean);
});

test('CLI rejects ambiguous flags, invalid numbers and incomplete arguments', t => {
  const { run, local } = sandbox(t);
  for (const args of [
    [], ['brief.vtt', '--wat'], ['brief.vtt', '--max-cps', '-1'],
    ['brief.vtt', '--min-ms', '900', '--max-ms', '800'],
    ['brief.vtt', '--shift', '-1.1', '--out', 'new.vtt'],
    ['brief.vtt', '--shift', '10'], ['brief.vtt', '--out', 'new.vtt'],
    ['brief.vtt', 'film clip.srt', '--shift', '10', '--out', 'new.vtt'],
  ]) {
    const result = run('--json', ...args);
    assert.equal(result.status, 2, result.stdout);
    assert.equal(JSON.parse(result.stdout).errors[0].file, null);
    assert.equal(fs.existsSync(local('new.vtt')), false);
  }
});
