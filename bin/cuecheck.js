#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { TextDecoder } = require('node:util');
const { version } = require('../package.json');
const { analyze, shift } = require('../src/timing.js');

const help = `Check subtitle timing or shift a copy of one UTF-8 SRT or WebVTT file.

Usage
  cuecheck FILE... [options]
  cuecheck FILE --shift MS --out NEW_FILE [options]

Options
  --min-ms N    Flag cues shorter than N milliseconds (default 800)
  --max-ms N    Flag cues longer than N milliseconds (default 7000)
  --max-cps N   Flag reading speeds above N characters per second (default 20)
  --shift MS    Move all cue times by a signed integer number of milliseconds
  --out PATH    Write shifted subtitles to a new file without overwriting
  --json        Print one JSON report, omitting subtitle text
  --            Treat all remaining arguments as file names
  -h, --help    Show this help
  -v, --version Show the installed version

Use 0 to disable a duration or reading speed check. Positive shifts delay cues.
Exit codes are 0 for clean checks or a successful shift, 1 for findings,
and 2 for an invalid command, unreadable input or unsafe output.

Examples
  cuecheck film.srt trailer.vtt --json
  cuecheck film.srt --shift -250 --out earlier.srt`;

function parse(args) {
  const files = [];
  const options = {};
  const seen = new Set();
  let shiftMs, output;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--') {
      files.push(...args.slice(i + 1));
      break;
    }
    if (!flag.startsWith('-')) {
      files.push(flag);
      continue;
    }
    if (flag === '--json') continue;
    if (!['--min-ms', '--max-ms', '--max-cps', '--shift', '--out'].includes(flag)) {
      throw new Error('Unknown option ' + flag + '. Run cuecheck --help for usage.');
    }
    if (seen.has(flag)) throw new Error('Duplicate option ' + flag + '.');
    seen.add(flag);
    const value = args[++i];
    if (!value || value.startsWith('--')) throw new Error('Missing value for ' + flag + '.');
    if (flag === '--out') {
      output = value;
      continue;
    }
    const n = Number(value);
    if (flag === '--shift') {
      if (!/^[+-]?\d+$/.test(value) || !Number.isSafeInteger(n)) {
        throw new Error('--shift requires an integer in milliseconds.');
      }
      shiftMs = n;
    } else if (flag === '--max-cps') {
      if (!/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(n)) {
        throw new Error('--max-cps requires a non-negative number.');
      }
      options.maxCps = n;
    } else {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(n)) {
        throw new Error(flag + ' requires a non-negative integer in milliseconds.');
      }
      options[flag === '--min-ms' ? 'minMs' : 'maxMs'] = n;
    }
  }
  if (!files.length) throw new Error('Provide at least one file. Run cuecheck --help for usage.');
  const { minMs = 800, maxMs = 7000 } = options;
  if (maxMs && minMs > maxMs) throw new Error('--min-ms cannot exceed --max-ms.');
  if ((shiftMs === undefined) !== (output === undefined)) {
    throw new Error('Use --shift and --out together.');
  }
  if (output && files.length !== 1) throw new Error('Shifting requires exactly one input file.');
  return { files, options, shiftMs, output };
}

function read(file) {
  const bytes = fs.readFileSync(file);
  // In TextDecoder, ignoreBOM keeps the original BOM in the string.
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  if (!bytes.includes(0)) {
    try {
      return decoder.decode(bytes);
    } catch (err) {
      if (err.code !== 'ERR_ENCODING_INVALID_ENCODED_DATA') throw err;
    }
  }
  throw new Error('Expected UTF-8 subtitles. Convert the file to UTF-8 and try again.');
}

function processFile(file, { options, shiftMs, output }) {
  const text = read(file);
  const checked = output ? shift(text, shiftMs) : text;
  const { format, cues, issues } = analyze(checked, options);
  const result = { file, format, cueCount: cues.length, issues };
  if (output) {
    try {
      fs.writeFileSync(output, checked, { encoding: 'utf8', flag: 'wx' });
    } catch (err) {
      if (err.code === 'EEXIST') throw new Error(output + ' already exists. Choose a new output path.');
      throw err;
    }
    Object.assign(result, { output, shiftMs });
  }
  return result;
}

function printReport({ results, errors }) {
  for (const { file, cueCount, issues, output, shiftMs } of results) {
    const label = output ? `${file} -> ${output} (${shiftMs} ms)` : file;
    const cueLabel = cueCount === 1 ? 'cue' : 'cues';
    const issueLabel = issues.length === 1 ? 'issue' : 'issues';
    console.log(`${label}  ${cueCount} ${cueLabel}, ${issues.length} ${issueLabel}`);
    for (const issue of issues) {
      const cue = issue.index == null ? '' : `  Cue ${issue.index}`;
      console.log(`  Line ${issue.line}${cue}  [${issue.code}] ${issue.message}`);
    }
  }
  for (const { file, message } of errors) console.error(`${file || 'cuecheck'}: ${message}`);
}

function main(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) return console.log(help);
  if (args.length === 1 && ['-v', '--version'].includes(args[0])) return console.log(version);

  const report = { results: [], errors: [] };
  try {
    const config = parse(args);
    for (const file of config.files) {
      try {
        report.results.push(processFile(file, config));
      } catch (err) {
        report.errors.push({ file, message: err.message });
      }
    }
  } catch (err) {
    report.errors.push({ file: null, message: err.message });
  }
  const end = args.indexOf('--');
  if (args.slice(0, end === -1 ? args.length : end).includes('--json')) {
    console.log(JSON.stringify(report));
  } else {
    printReport(report);
  }
  if (report.errors.length) process.exitCode = 2;
  else if (report.results.some(r => !r.output && r.issues.length)) process.exitCode = 1;
}

main(process.argv.slice(2));
