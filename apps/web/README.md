# PerpGuard web

Liquidation analytics for Perpl: a static archive. Next.js App Router,
Tailwind, Recharts, dark only, exported to plain files.

Perpl ended trading on 17 Dec 2026. Every figure on the site comes from JSON
files under `public/data/`, written by `pnpm export:data` from the
full-history index (see the repository README, "Rebuilding the data"). The
browser fetches them from `/data/`; there is no server, no session and no
sign-in. `src/lib/api.ts` is the only data access, and the layout of the files
is `packages/shared/src/static/`.

```sh
pnpm --filter @perpguard/web dev     # http://localhost:3000, reads public/data/
pnpm --filter @perpguard/web build   # static export into out/
```

Without `public/data/` every page still builds and renders; its figures say
which file is missing.

Every window ends where the data ends (`meta.json`'s `blockAtMs`, the last
indexed block's time), never at the reader's clock: "24H" is the last 24 hours
of the data. The header and the footer say the date it ends.

Pure helpers live in `src/lib` and have `node --test` tests; nothing in there
does I/O.

## Five sections, all public

Overview, Markets, Traders, Liquidations and Risk, plus Compare, the trader
pages and Data & Methodology (`/status`).

One timeframe control per section — 24H / 7D / 30D / All, defaulting to 30D —
sits in the header of Overview, Markets, Traders and Liquidations and drives
every figure on the page; the tabs carry it between sections. Risk has no
timeframe: it is contract state at the last indexed block, and says which.

## One page for every account

`/traders/[query]` (an address, part of one, or an account id) is exported
once, as `/traders/_`, and every `/traders/<query>` is rewritten to it: by
`next.config.ts` under `next dev`, by `vercel.json` in production. The page
reads the real query from the address bar after it loads. Any other host
needs the same rewrite.

`vercel.json` also redirects the retired URLs (`/bot`, `/link`, `/privacy`,
`/copy/<id>`, `/wallets/…`) so old links do not 404.

`docs/frontend-mockup.html` is the layout reference. Its figures are
hand-written; only its structure, density and wording were taken.
