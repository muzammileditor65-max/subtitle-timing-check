(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SubtitleTiming = factory();
})(globalThis, function () {
  'use strict';

  const srtClock = /^(\d{2,}):([0-5]\d):([0-5]\d),(\d{3})$/;
  const vttClock = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/;
  // Keep separators and the suffix intact for lossless rewriting.
  const timing = /^([ \t]*)(\S+)([ \t]+-->[ \t]+)(\S+)([ \t].*)?$/;
  const blank = /^[ \t]*$/;
  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

  function readClock(token, format) {
    const match = (format === 'vtt' ? vttClock : srtClock).exec(token);
    if (!match) return null;
    const [, hours = '0', minutes, seconds, fraction] = match;
    const ms = +hours * 3600000 + +minutes * 60000 + +seconds * 1000 + +fraction;
    return Number.isSafeInteger(ms) ? ms : null;
  }

  function writeClock(ms, original) {
    const pad = (n, width = 2) => String(n).padStart(width, '0');
    const hours = Math.floor(ms / 3600000);
    const parts = original.split(':');
    const prefix = parts.length === 3 || hours > 0 ? pad(hours, parts[0].length) + ':' : '';
    return prefix + pad(Math.floor(ms / 60000) % 60) + ':' +
      pad(Math.floor(ms / 1000) % 60) + original.slice(-4, -3) + pad(ms % 1000, 3);
  }

  function characterCount(text) {
    const visible = text.replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/?(?:b|i|u|s|font|v|c|lang|ruby|rt)(?:[ \t.][^<>\n]*)?>/gi, '')
      .replace(/<(?:\d{2,}:)?\d\d:\d\d\.\d{3}>|\{\\[^{}\n]*\}/g, '')
      .replace(/&(?:amp|lt|gt|nbsp|lrm|rlm|quot|apos|#\d+|#x[\da-f]+);/gi, '_')
      .replace(/\s+/g, ' ').trim();
    let length = 0;
    for (const _ of segmenter ? segmenter.segment(visible) : visible) length++;
    return length;
  }

  function parse(text) {
    if (typeof text !== 'string') throw new TypeError('Expected subtitle text as a string.');
    const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
    const parts = text.slice(bom.length).split(/(\r\n|\n|\r)/);
    const lines = parts.filter((_, i) => i % 2 === 0);
    const vtt = /^WEBVTT(?:[ \t]|$)/.test(lines[0]);
    const format = vtt ? 'vtt' : 'srt';
    const cues = [];
    const issues = [];
    function malformed(line, message, index = null) {
      issues.push({ index, line, code: 'malformed', message });
    }

    // Only the start of a block (after an optional ID) can be a timing line.
    // A subtitle may itself contain arrows, numbers, or more than one line.
    for (let i = 0; i < lines.length;) {
      if (blank.test(lines[i])) { i++; continue; }
      const first = i;
      while (i < lines.length && !blank.test(lines[i])) i++;
      if (vtt && first === 0) {
        for (let j = 0; j < i; j++) {
          if (lines[j].includes('-->')) {
            malformed(j + 1, 'Separate the WEBVTT header and the first cue with a blank line.');
            break;
          }
        }
        continue;
      }
      if (vtt && /^(?:NOTE(?:[ \t]|$)|(?:STYLE|REGION)[ \t]*$)/.test(lines[first])) continue;

      const hasId = vtt ? !lines[first].includes('-->') : /^[ \t]*\d+[ \t]*$/.test(lines[first]);
      const row = first + (hasId && first + 1 < i ? 1 : 0);
      const line = row + 1;
      const match = timing.exec(lines[row]);
      const start = match && readClock(match[2], format);
      const end = match && readClock(match[4], format);
      if (start === null || end === null || (match[5] || '').includes('-->')) {
        const sample = vtt ? '00:01.000 --> 00:03.000' : '00:00:01,000 --> 00:00:03,000';
        malformed(line, 'Invalid timing. Expected a line like ' + sample + '.');
        continue;
      }

      const index = cues.length + 1;
      const payload = lines.slice(row + 1, i);
      const extra = payload.findIndex(s => /^[ \t]*(?:\d+:){1,2}\d+[.,]\d+[ \t]*-->/.test(s));
      if (extra !== -1) {
        malformed(line + 1 + extra, 'Possible missing blank line between cues.', index);
      }
      if (!payload.length) malformed(line, 'This cue has no subtitle text.', index);
      const duration = end - start;
      if (duration <= 0) {
        issues.push({ index, line, code: 'duration', message: 'End time must be after start time.' });
      }
      cues.push({ index, line, start, end, duration, text: payload.join('\n') });
    }
    if (!cues.length && !issues.length) malformed(1, 'No subtitle cues found.');
    return { format, cues, issues, parts, bom };
  }

  function analyze(text, { minMs = 800, maxMs = 7000, maxCps = 20 } = {}) {
    for (const [key, value] of Object.entries({ minMs, maxMs, maxCps })) {
      if (!Number.isFinite(value) || value < 0) {
        throw new RangeError(key + ' must be a non-negative number. Use zero to disable this check.');
      }
    }
    const { format, cues, issues } = parse(text);
    function flag(cue, code, message) {
      issues.push({ index: cue.index, line: cue.line, code, message });
    }
    let previous;
    for (const cue of cues) {
      if (previous && cue.start < previous.start) {
        flag(cue, 'order', 'Starts before cue ' + previous.index + '.');
      }
      previous = cue;
      const ms = cue.duration;
      cue.cps = ms > 0 ? (characterCount(cue.text) * 1000) / ms : null;
      if (ms <= 0) continue;
      if (minMs && ms < minMs) flag(cue, 'short', 'Visible for ' + ms + ' ms, below ' + minMs + ' ms.');
      if (maxMs && ms > maxMs) flag(cue, 'long', 'Visible for ' + ms + ' ms, above ' + maxMs + ' ms.');
      if (maxCps && cue.cps > maxCps) {
        flag(cue, 'speed', 'Reading speed exceeds ' + maxCps + ' characters per second.');
      }
    }

    // Retain the furthest end so nested cues cannot hide later collisions.
    const ordered = cues.filter(cue => cue.duration > 0).sort((a, b) => a.start - b.start);
    let active;
    for (const cue of ordered) {
      if (active && cue.start < active.end) {
        const overlap = Math.min(cue.end, active.end) - cue.start;
        flag(cue, 'overlap', 'Overlaps cue ' + active.index + ' by ' + overlap + ' ms.');
      }
      if (!active || cue.end > active.end) active = cue;
    }
    issues.sort((a, b) => a.line - b.line);
    return { format, cues, issues };
  }

  function shift(text, offsetMs) {
    if (!Number.isSafeInteger(offsetMs)) {
      throw new RangeError('Enter a whole number of milliseconds to shift.');
    }
    const { cues, issues, parts, bom } = parse(text);
    if (issues.length) throw new Error('Line ' + issues[0].line + ': ' + issues[0].message);
    for (const cue of cues) {
      const start = cue.start + offsetMs;
      const end = cue.end + offsetMs;
      if (start < 0) throw new RangeError('Cue ' + cue.index + ' would start before zero.');
      if (!Number.isSafeInteger(end)) throw new RangeError('Shifted timestamp is too large.');
      const pos = (cue.line - 1) * 2;
      const [, indent, from, arrow, to, suffix = ''] = timing.exec(parts[pos]);
      parts[pos] = indent + writeClock(start, from) + arrow + writeClock(end, to) + suffix;
    }
    return bom + parts.join('');
  }

  return { analyze, shift };
});
