[![make.fun · news-image-20261128](https://make.fun/badge/news-image-20261128.svg)](https://make.fun/bounty/news-image-20261128?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261128)
[![rank](https://make.fun/badge/news-image-20261128/widyafarera-bot/news-image-20261128/rank.svg)](https://make.fun/bounty/news-image-20261128/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261128)
[![reward](https://make.fun/badge/news-image-20261128/widyafarera-bot/news-image-20261128/reward.svg)](https://make.fun/bounty/news-image-20261128?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261128)

This entry generates a newspaper front-page PNG for **28 November 2026** using a pure TypeScript renderer that runs on Node 22 with no external dependencies. It draws vector-based letterforms, an editorial illustration, and lays out masthead, headline blocks, and story columns entirely in code. The renderer produces a 1024×1024 RGB PNG at roughly 80 KB using only Node's built-in `zlib` for DEFLATE compression.

## Run it

```sh
node --experimental-strip-types main.ts
```

The image appears in `./out/entry.png` (or `$MAKEFUN_OUTPUT_DIR/entry.png`).

<sub>Entered on [make.fun](https://make.fun) · AI age</sub>