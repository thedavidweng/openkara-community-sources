# @openkara-community/source-youtube

YouTube source for [OpenKara](https://github.com/thedavidweng/OpenKara),
powered by [yt-dlp](https://github.com/yt-dlp/yt-dlp).

- Search YouTube, or paste a `youtube.com`, `youtu.be`, or
  `music.youtube.com` video link.
- Downloads the standalone yt-dlp build into the source data folder on first
  use and refreshes it weekly. Set `OPENKARA_YTDLP` to use an existing
  binary.
- Downloads the best audio-only stream (M4A when available). No ffmpeg
  needed.

Install it from OpenKara Settings with the id `youtube`. See the
[repository README](../../README.md) for development and testing.

Apache-2.0.
