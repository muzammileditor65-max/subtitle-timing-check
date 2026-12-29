# Contributing to Subtitle Timing Check

## Report a problem

Include the smallest SRT or WebVTT sample that reproduces the issue. Replace private dialogue with invented text while keeping the relevant timestamps, line breaks and text lengths.

Describe what you expected and what happened. For a CLI report, include the exact command, Node.js version and exit code. For a browser report, include the browser version, interface language and steps to reproduce.

## Make a change

Use Node.js 18 or newer. From the project root, run the tests and try both sample files.

```sh
npm test
node bin/cuecheck.js examples/clean.vtt
node bin/cuecheck.js examples/station.srt
```

The clean sample should exit with code 0. The station sample deliberately triggers findings and should exit with code 1.

- Keep timing rules in the shared engine so the browser and CLI agree.
- Add a regression test for a bug fix. For timing changes, cover boundary values and check both subtitle formats.
- Keep browser processing local. Update both English and Hindi text when changing the interface.
- For browser changes, open `web/index.html` directly, then run `npm run build` and open `dist/subtitle-timing-check.html` offline. Check the findings, preview a shift and reopen the downloaded copy.
- Update the README if options, defaults or output change.

Before opening a pull request, run `npm test` again. Summarize the problem, the change and the checks you ran. Include a short before-and-after example for changes to timing behavior.
