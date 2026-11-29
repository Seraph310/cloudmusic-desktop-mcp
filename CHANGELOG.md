# Changelog

## 0.2.1 — Unreleased

### Fixed

- Discover the running client's player-state module and exact desktop-search
  export instead of relying on fixed Webpack module numbers.
- Report control-channel, queue, and client-search readiness separately, so an
  open debug port no longer implies working queue control.
- Handle multiple renderers and replaced runtimes, bound probe/request times,
  and include the runtime script in the Python package.

### Validation

- 35 automated tests passed, including runtime-discovery fixtures.
- Live status, queue reads, and desktop-client search verified on
  `3.1.24.204791`.
- Live status, queue reads, song/playlist search, volume, playback mode, and
  desktop-lyrics visibility verified on `3.1.44.205670` x64. Changed settings
  were restored. Live queue replacement, clearing, and addition were not tested.

### Thanks

Thank you to [zhuobichen](https://github.com/zhuobichen) for finding and
documenting the module-number compatibility failure on NetEase Cloud Music
`3.1.41.205529`, including the misleading readiness status and search fallback
limitations. The detailed [compatibility notes](https://github.com/zhuobichen/zhaowen-mcp/blob/main/cloudmusic-desktop-mcp/VENDOR-NOTES.md)
helped identify the problem and informed this fix.
