# Subtitle Timing Check

Check SRT and WebVTT subtitles for timing problems or move every cue by the same number of milliseconds. Video editors and translators can preview a fix in the browser. Developers can check several files at once from the command line. Both use the same dependency-free JavaScript engine.

## Try it offline

1. [Download the v0.1.0 ZIP](https://github.com/muzammileditor65-max/subtitle-timing-check/archive/refs/tags/v0.1.0.zip), extract the whole folder and open `web/index.html` in a browser. No server or installation is required.
2. Choose English or Hindi and open a UTF-8 `.srt` or `.vtt` file up to 5 MiB. Try [station.srt](examples/station.srt) to see timing issues or [clean.vtt](examples/clean.vtt) for a clean example.
3. Review the findings. If all subtitles appear half a second early, select **Later** and enter **500** ms. If they appear half a second late, select **Earlier** and enter **500** ms.
4. Download the adjusted copy. Your original stays unchanged.

The browser processes subtitles locally. To carry the tool as a single offline file, run `npm run build` from the project root and copy `dist/subtitle-timing-check.html`.

**Try the sample.** Cue 3 overlaps cue 2 by 300 ms. Cue 4 lasts just 600 ms. Choose **Issues only** to see both. Choose **Save report** for the original file's JSON findings without dialogue.

**हिन्दी में** — [ZIP डाउनलोड करें](https://github.com/muzammileditor65-max/subtitle-timing-check/archive/refs/tags/v0.1.0.zip) और पूरा फ़ोल्डर निकालें। `web/index.html` खोलें और **हिन्दी** चुनें। अपनी SRT या VTT फ़ाइल खोलें। अगर सबटाइटल आधा सेकंड देर से आ रहे हैं तो **पहले** चुनकर **500** लिखें और **कॉपी डाउनलोड करें** दबाएँ। मूल फ़ाइल वैसी ही रहेगी।

## Run from the command line

With Node.js 18 or newer, install the CLI directly from the GitHub release and check a local file.

```sh
npm install --global https://github.com/muzammileditor65-max/subtitle-timing-check/archive/refs/tags/v0.1.0.tar.gz
cuecheck --version
cuecheck your-file.srt
```

To try the CLI without installing it, run these examples from the extracted project folder.

```sh
node bin/cuecheck.js examples/station.srt
node bin/cuecheck.js examples/clean.vtt
```

The first command exits with code 1 because the sample contains issues. The second exits with code 0.

Run `npm install -g .` to install the local checkout as `cuecheck`. To create a local package archive, run `npm pack`.

```text
cuecheck FILE... [--json] [--min-ms N] [--max-ms N] [--max-cps N]
cuecheck FILE --shift SIGNED_INTEGER_MS --out NEW_PATH [--json]
```

```sh
cuecheck examples/station.srt examples/clean.vtt --json
cuecheck examples/clean.vtt --max-cps 17 --max-ms 0
cuecheck examples/clean.vtt --shift 500 --out delayed.vtt
```

Use `--` to end options before a filename that starts with a dash. Use `-h` or `--help` for usage and `-v` or `--version` for the version.

## What gets checked

The checker flags malformed cues, out-of-order starts, overlaps and durations of zero or less. You can also tune these checks. Set any threshold to `0` to disable that check.

| Option | Default | What it controls |
| --- | ---: | --- |
| `--min-ms` | 800 | Minimum cue duration in milliseconds |
| `--max-ms` | 7000 | Maximum cue duration in milliseconds |
| `--max-cps` | 20 | Maximum reading speed in characters per second |

A shift moves every start and end time equally, so it preserves durations and gaps. It cannot correct gradual drift or remove overlaps. Shifting requires one input and a new output path. It stops if there are no cues, a cue is malformed, a duration is zero or negative, or a shifted timestamp would be negative. Input must be UTF-8. The output preserves the UTF-8 byte order mark if present.

Use blank lines between cues and a `WEBVTT` header for VTT. The checker handles cue boundaries. It leaves inline karaoke timestamps and streaming timestamp maps unchanged, so use a specialist editor for those files. Reading speed is an estimate. The engine uses grapheme clusters where supported and ignores common formatting tags.

## Use in scripts

| Exit code | Meaning |
| ---: | --- |
| 0 | No lint findings, or the shift succeeded |
| 1 | Lint found issues |
| 2 | Invalid arguments, input error or output error |

With `--json`, the report contains two arrays.

- Each entry in `results` includes `file`, `format`, `cueCount` and an `issues` array. A successful shift adds `output` and `shiftMs`.
- Each entry in `errors` includes `file` and `message`.

Each issue includes `index`, `line`, `code` and `message`.

## Project status and feedback

[v0.1.0](https://github.com/muzammileditor65-max/subtitle-timing-check/releases/tag/v0.1.0) is the first public release. [@muzammileditor65-max](https://github.com/muzammileditor65-max) owns the repository and published the release with help from Codex.

If a subtitle file behaves unexpectedly, [open an issue](https://github.com/muzammileditor65-max/subtitle-timing-check/issues/new) with your browser or Node.js version, the result you expected and a short example. Replace private dialogue with invented text and keep the original timestamps.

## Development

Run `npm test` from the project root. See [Contributing](CONTRIBUTING.md) for testing guidance and [Changelog](CHANGELOG.md) for release notes.

## License

MIT
