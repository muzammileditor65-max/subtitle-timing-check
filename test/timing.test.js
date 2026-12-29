'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { analyze, shift } = require('../src/timing');

const sample = '10\n00:00:01,000 --> 00:00:03,000\nHello!\n';
const codes = (text, opts) => analyze(text, opts).issues.map(issue => issue.code);
const structural = { minMs: 0, maxMs: 0, maxCps: 0 };

test('SRT results use sequential cue numbers and original source lines', () => {
  const text = sample + '\n45\n00:00:03,000 --> 00:00:04,500\nहैलो\nدنیا';
  const { format, cues, issues } = analyze(text);
  assert.equal(format, 'srt');
  assert.deepEqual(issues, []);
  assert.deepEqual(cues[0], {
    index: 1, line: 2, start: 1000, end: 3000, duration: 2000, cps: 3, text: 'Hello!'
  });
  assert.equal(cues[1].index, 2);
  assert.equal(cues[1].line, 6);
  assert.equal(cues[1].text, 'हैलो\nدنیا');
});

test('the browser build has no CommonJS requirement', () => {
  const source = readFileSync(require.resolve('../src/timing'), 'utf8');
  const context = { Intl: {} };
  runInNewContext(source, context);
  const api = context.SubtitleTiming;
  assert.equal(api.analyze(sample).issues.length, 0);
  assert.equal(api.shift(sample, 0), sample);
  assert.equal(api.analyze(sample.replace('Hello!', '😀')).cues[0].cps, 0.5);
});

test('shift preserves numbering, BOM, mixed line endings, spacing, coordinates, and arrows in dialogue', () => {
  const before = '\uFEFF007\r\n\t00:00:59,999  -->\t00:01:02,000 X1:5 X2:150 Y1:1 Y2:9  \r\n' +
    'Look --> here at 00:00:59,999\rNext line.\n \t\r00:59:58,125 --> 01:00:00,315\nEnd';
  const after = before.replace('00:00:59,999  -->\t00:01:02,000', '00:01:00,000  -->\t00:01:02,001')
    .replace('00:59:58,125 --> 01:00:00,315', '00:59:58,126 --> 01:00:00,316');
  assert.equal(shift(before, 1), after);
  assert.equal(shift(after, -1), before);
  assert.equal(shift(before, 0), before);
});

test('WebVTT shifts cue boundaries only, preserving metadata, notes, styles, IDs and settings', () => {
  const vtt = '\uFEFFWEBVTT - Cast\nKind: captions\nLanguage: hi\n\n' +
    'NOTE an example\n00:01.000 --> 00:03.500\n\n' +
    'STYLE\n::cue { color: lime }\n\nREGION\nid:title\n\n' +
    'intro\n00:01.000 --> 00:03.500 line:90% align:start region:title\n' +
    '<v Guest>Open --> close</v>\n\n00:00:04.004 --> 00:00:05.500\nनमस्ते\n';
  const { format, cues, issues } = analyze(vtt);
  assert.equal(format, 'vtt');
  assert.deepEqual(issues, []);
  assert.deepEqual(cues.map(c => [c.index, c.line, c.start]), [[1, 15, 1000], [2, 18, 4004]]);
  assert.equal(shift(vtt, -1000), vtt
    .replace('00:01.000 --> 00:03.500 line:', '00:00.000 --> 00:02.500 line:')
    .replace('00:00:04.004 --> 00:00:05.500', '00:00:03.004 --> 00:00:04.500'));
});

test('WebVTT adds an hour field only when needed and keeps long hour fields', () => {
  const vtt = 'WEBVTT\n\n59:59.990 --> 01:00:00.020\nA\n\n099:59:59.990 --> 100:00:00.001\nB';
  const result = shift(vtt, 10);
  assert.match(result, /01:00:00\.000 --> 01:00:00\.030/);
  assert.match(result, /100:00:00\.000 --> 100:00:00\.011/);
});

test('overlap checks find nested cues and do not count touching boundaries', () => {
  const text = 'WEBVTT\n\n00:01.000 --> 00:10.000\nA\n\n00:02.000 --> 00:03.000\nB\n\n' +
    '00:04.000 --> 00:09.000\nC\n\n00:10.000 --> 00:11.000\nD';
  const { issues } = analyze(text, structural);
  assert.deepEqual(issues.map(i => [i.index, i.line, i.code]), [[2, 6, 'overlap'], [3, 9, 'overlap']]);
  assert.match(issues[1].message, /cue 1.*5000 ms/);
  assert.deepEqual(codes(shift(text, 500), structural), ['overlap', 'overlap']);
});

test('out-of-order cues keep their input order, disjoint cues do not overlap', () => {
  const vtt = 'WEBVTT\n\n00:05.000 --> 00:06.000\nA\n\n00:02.000 --> 00:03.000\nB';
  const { cues, issues } = analyze(vtt);
  assert.deepEqual(cues.map(cue => cue.start), [5000, 2000]);
  assert.deepEqual(issues.map(i => [i.index, i.code]), [[2, 'order']]);
  assert.throws(() => shift(vtt, -2001), /Cue 2.*before zero/);
  assert.equal(analyze(shift(vtt, -2000)).cues[1].start, 0);
});

test('default duration and speed thresholds have inclusive boundaries and support zero', () => {
  const timed = (end, count) => 'WEBVTT\n\n00:00.000 --> 00:' + end + '\n' + 'a'.repeat(count);
  assert.deepEqual(codes(timed('00.800', 16)), []);
  assert.deepEqual(codes(timed('07.000', 10)), []);
  assert.deepEqual(codes(timed('00.799', 16)), ['short', 'speed']);
  assert.deepEqual(codes(timed('07.001', 1)), ['long']);
  assert.deepEqual(codes(timed('00.050', 40), structural), []);
  assert.deepEqual(codes(timed('09.000', 10), { maxMs: 0 }), []);
  assert.deepEqual(codes(sample, { minMs: 2500, maxCps: 2.9 }), ['short', 'speed']);
  assert.deepEqual(codes(sample, { maxMs: 1900 }), ['long']);
});

test('reading speed counts visible graphemes, spaces and entities, excluding common markup', () => {
  const text = 'WEBVTT\n\n00:00.000 --> 00:01.000\n<v A><b>e\u0301</b> &amp;\n<c.ok>👩🏽‍💻</c></v>';
  assert.equal(analyze(text).cues[0].cps, 5);
  assert.equal(analyze(sample.replace('Hello!', '{\\an8}<i>Hi</i>')).cues[0].cps, 1);
});

test('nonpositive duration is a blocking issue, never a speed or length finding', () => {
  for (const end of ['00:00:01,000', '00:00:00,700']) {
    const text = sample.replace('00:00:03,000', end);
    assert.deepEqual(codes(text), ['duration']);
    assert.equal(analyze(text).cues[0].cps, null);
    assert.throws(() => shift(text, 400), /Line 2:.*after start/);
  }
});

test('malformed blocks are reported without dropping later valid cues', () => {
  const text = '1\n00:00:60,000 --> 00:01:03,123\nBad\n\n' + sample;
  const { cues, issues } = analyze(text);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].line, 6);
  assert.deepEqual(issues.map(i => [i.line, i.code, i.index]), [[2, 'malformed', null]]);
  assert.throws(() => shift(text, 100), /Line 2:.*timing/);
});

test('refuses malformed clocks, empty cues, missing separators and files with no cues', () => {
  for (const text of [
    '', '   \n\n', 'WEBVTT\n\nNOTE only\n', 'plain text\n',
    'WEBVTT\n00:01.000 --> 00:02.000\nToo soon\n',
    'WEBVTT\n\n00:60.000 --> 01:02.000\nA',
    'WEBVTT\n\n00:01,123 --> 00:02,456\nA',
    'WEBVTT\n\n00:01.000 --> 00:02.000\n\n',
    sample.replace(',000', ',02'), sample.replace('-->', '->'),
    sample.replace('00:00:', '00:60:'), sample.replace('00:00:', '9999999999999999:00:'),
    sample + sample, sample + '\n42\nBroken timing\nNever discard me!',
  ]) {
    assert.ok(codes(text).includes('malformed'), JSON.stringify(text));
    assert.throws(() => shift(text, 0), /Line \d+:/);
  }
});

test('invalid API inputs and unsafe shifts fail with actionable errors', () => {
  assert.throws(() => analyze(null), /text/);
  for (const bad of [NaN, Infinity, '250', 0.5, undefined, null, 2 ** 53]) {
    assert.throws(() => shift(sample, bad), /whole number/);
  }
  for (const bad of [{ minMs: -1 }, { maxMs: NaN }, { maxCps: '20' }]) {
    assert.throws(() => analyze(sample, bad), /non-negative/);
  }
  assert.throws(() => shift(sample, Number.MAX_SAFE_INTEGER), /too large/);
  assert.throws(() => shift(sample, -1001), /before zero/);
  assert.equal(analyze(shift(sample, -1000)).cues[0].start, 0);
});
