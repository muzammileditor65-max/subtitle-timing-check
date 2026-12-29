# Changelog

## v0.1.0

- Added a shared JavaScript engine for checking UTF-8 SRT and WebVTT files for malformed cues, timing order, overlaps, duration and reading speed.
- Added an offline English and Hindi browser interface with shift previews and downloads of adjusted copies.
- Added the `cuecheck` CLI with multi-file checks, configurable thresholds, JSON reports and exit codes for scripts.
- Added single-file time shifts that preserve a UTF-8 byte order mark and reject invalid cues or negative output timestamps.
- Included sample subtitles and a build command for a standalone offline HTML file.
