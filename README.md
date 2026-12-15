<div align="center">

<img src="brand/perpguard-logo.png" width="96" alt="PerpGuard">

<h1>PerpGuard</h1>

<p><b>Liquidation analytics for Perpl.</b></p>

<p>
<a href="https://perpguard.app"><img src="https://img.shields.io/badge/status-archived-64748b?style=flat-square&labelColor=161b22" alt="status: archived"></a>
<a href="https://github.com/0xMigzy/PerpGuard/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/0xMigzy/PerpGuard/ci.yml?branch=main&label=ci&style=flat-square&labelColor=161b22" alt="ci status"></a>
<img src="https://img.shields.io/badge/tests-383-22c55e?style=flat-square&labelColor=161b22" alt="tests: 383">
<img src="https://img.shields.io/badge/built%20for-Monad%20Metropolis-836ef9?style=flat-square&labelColor=161b22" alt="built for: Monad Metropolis">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square&labelColor=161b22" alt="license: MIT"></a>
</p>

</div>

Perpl ended trading on 17 Dec 2026. PerpGuard was built for Monad Metropolis and tested on mainnet with my own funds. It is now the final analytics of every liquidation on Perpl.

## For recruiters

**PerpGuard**: liquidation analytics for the Perpl perpetuals exchange on Monad, built from a full-history index of the exchange's contract. Built for the Monad Metropolis hackathon. Until trading ended it also ran a Telegram bot that warned before liquidation and added margin on mainnet, tested with my own funds; that version is tagged [`v1-live-bot`](https://github.com/0xMigzy/PerpGuard/tree/v1-live-bot).

**Problem it measured:** On Perpl, each position has its own margin, so traders were liquidated even when their account held enough spare funds to save the position. Nearly two in three liquidations since launch fall in that group (63.3%, 11 Feb to 14 Dec 2026).

**My role:** I designed and built it on my own: the indexer, the data pipeline, the analytics and the web app (and, in v1, the back end and the bot).

**Tech stack**
- **Front end:** Next.js (static export), React, TypeScript, Tailwind CSS, Recharts
- **On-chain data:** Envio HyperIndex and HyperSync, viem, PostgreSQL
- **Data export:** Node.js, node-postgres, Zod
- **Hosting:** Vercel (static files only, no server)
- **Quality:** 383 automated tests, GitHub Actions CI

**Architecture**

```text
Monad mainnet ──▶ Envio HyperSync ──▶ apps/indexer ──▶ PostgreSQL
                                                          │
                                                          ▼
                       Monad RPC (block time, balances) ──▶ pnpm export:data
                                                          │
                                                          ▼
                                     apps/web/public/data/*.json ──▶ Next.js static build ──▶ Vercel
```

**Highlights**
- Indexed the exchange's full history from its deployment block: 113 million events, all 5,044 liquidations since launch.
- Every figure is computed by one tested SQL reader, exported once, and served as static files: no back end to run or pay for.
- The rebuilt exchange balance is checked against the contract's own balance at one block on every export.

**Links:** [perpguard.app](https://perpguard.app)

---

## What it shows

Perpl used isolated margin: each position carried its own collateral, and the account's free balance was never used to save it. So traders were liquidated while holding spare AUSD that would have kept the position open.

From Perpl's launch on 11 Feb 2026 to 14 Dec 2026 (block 130,860,801), 3,194 of 5,044 mainnet liquidations (63.3%) hit accounts whose free balance could have covered the top-up that would have kept the position above maintenance margin. Over the 30 days to 14 Dec 2026: 427 of 706 (60.5%). The site shows the same figures for whatever window is picked, up to the last block exported.

![A trader's page on perpguard.app showing how many of their liquidations were rescuable](docs/images/trader-card.png)
*A trader's page: their liquidations over the window, and how many their free balance could have prevented.*

![The PerpGuard Overview page](docs/images/dashboard.png)
*The Overview: volume, fees and active traders over the window picked; open interest and the exchange balance at the end of the data.*

Six sections, all public and read-only: Overview, Markets (with a funding heatmap), Traders (leaderboards and a page for every account), Liquidations, Risk (every open position at the last indexed block, re-priced at each half-percent step from −50% to +50%), and Data & Methodology. Every window (24h, 7d, 30d, all) ends at the last indexed block, and the header says when that was.

## Data and provenance

| | Monad mainnet |
| --- | --- |
| Chain id | 143 |
| Perpl Exchange (proxy) | `0x34B6552d57a35a1D042CcAe1951BD1C370112a6F` |

**History.** The index starts at block 54,773,010, the Exchange proxy's deployment block (11 Feb 2026). Every liquidation since launch can be judged.

**Events.** 42 of the Exchange's 204 event types are handled: market listings and margin parameters, accounts and deposits, every position change, margin added and removed, liquidations and other forced exits, maker and taker fills, mark updates, and funding settlements. How each one is handled is listed in `apps/indexer/docs/EVENTS.md`.

**What it stores** (`apps/indexer/schema.graphql`): markets, traders, positions, fills, liquidations, margin actions, collateral flows, funding events, and per-day aggregates by market and by trader.

**Market names.** Market ids are the only key the contract, the index and the site share. Tickers and funding intervals come from Perpl's last market list, captured before its API went offline (`fixtures/context-mainnet-final.json`).

**What the archive keeps per account.** The profile, every active UTC day, open positions at the last block, and the latest 25 round trips and fills. The full history stays in the index.

## Accuracy

Every figure on the site names its window, and [Data & Methodology](https://perpguard.app/status) names the code that computes each one.

**The exchange balance is rebuilt from events and checked against the contract.** Indexed deposits minus withdrawals, plus the protocol treasury's own deposits and withdrawals (scanned off the chain by `pnpm protocol:flows`), are compared with the Exchange's AUSD balance at the same block on every export. They have differed by exactly 27.700465 AUSD since this was first measured on 6 Oct 2026, with no event that explains it; the page says so.

**Funding settled every 2,580 seconds, about 43 minutes, not hourly.** That is `funding_interval_sec` on every market in Perpl's context; the index measures the same.

**Adding margin reported failure while applying in full.** Perpl's `IncreasePositionCollateral` came back `st: 7 Failed, sr: 32 OrderDescIdTooLow` while the margin was credited to the micro: four of four times on testnet, and on mainnet, account #69, 12 to 13 Oct 2026, 8 of 10 top-ups reported that failure and all 10 were credited by exactly the amount sent. Details in `docs/evidence.md`.

**The index records no per-position fees.** `Position.feesCNS` is never written; fees exist per account per UTC day. Win rate, best and worst round trip, and profit factor are therefore before fees, and the site labels them so.

## Exporting the data

`pnpm export:data` reads the index in Postgres and writes every file the site needs to `apps/web/public/data/`. It is safe to re-run at any time: it writes to a temporary directory and swaps it in only when complete, so a failed run leaves the previous export untouched. Run it again after 17 Dec 2026 to capture the final state.

The export is not committed: `apps/web/public/data/` is gitignored (62.6 MB in 5,814 files on 14 Dec 2026) and goes to Vercel inside the prebuilt site (see [Deploying to Vercel](#deploying-to-vercel)). The one file an export changes in git is `fixtures/protocol-flows-mainnet.json`.

The database lives on the server; reach it through an SSH tunnel:

```bash
# terminal 1: forward local port 5433 to the server's Postgres
ssh -L 5433:127.0.0.1:5432 root@<server>

# terminal 2, in the repository
pnpm install
DATABASE_URL=postgres://<user>:<password>@127.0.0.1:5433/<db> pnpm export:data
git add fixtures/protocol-flows-mainnet.json && git commit -m "data: treasury scan to <block>"
```

- The session is read-only, on schema `perpguard_full` (override with `EXPORT_SCHEMA`).
- Every window ends at the timestamp of the last indexed block; that block and its time go in `meta.json`, which the site shows as "Data up to …".
- Besides Postgres it reads the public Monad RPC (`MONAD_RPC_URL`, default `https://rpc.monad.xyz`): the last block's timestamp, the Exchange's AUSD balance and each market's insurance fund. It first extends the treasury scan in `fixtures/protocol-flows-mainnet.json` to the index's block. Perpl's API is never called.
- A full run took 5 minutes on the server itself (14 Dec 2026) and wrote 62.6 MB in 5,814 files; over a tunnel, expect longer. `EXPORT_ACCOUNTS=4532,5213` exports only those accounts, for a quick test (it replaces the account files).

## Deploying to Vercel

The site is a static export: plain files, no server. The data is not in git, so Vercel cannot build the site from the repository. It is built on the machine that holds the export and uploaded prebuilt; `apps/web/vercel.json` turns Git deployments off (`git.deploymentEnabled: false`) so that a push never publishes a site without its data.

Once, at the repository root (the site imports `packages/shared`, so Vercel is linked at the root with the project's Root Directory set to `apps/web` and Framework Preset "Other"):

```bash
pnpm dlx vercel@69.1.0 login
pnpm dlx vercel@69.1.0 link
```

Every deploy, at the repository root:

```bash
pnpm install
# 1. the data: writes apps/web/public/data/ (database tunnel as above)
DATABASE_URL=postgres://<user>:<password>@127.0.0.1:5433/<db> pnpm export:data
# 2. the build: fetch the project settings, then run apps/web's `pnpm build`
#    (a clean static export to apps/web/out/, data included) and stage it with
#    vercel.json's redirects and rewrites in .vercel/output/
pnpm dlx vercel@69.1.0 pull --yes --environment=production
pnpm dlx vercel@69.1.0 build --prod
# 3. the deploy: upload .vercel/output/ as is; nothing is built on Vercel
pnpm dlx vercel@69.1.0 deploy --prebuilt --prod
```

For a preview instead, pull with `--environment=preview` and drop `--prod` from `build` and `deploy`. The prebuilt output was 74 MB in 5,896 files on 15 Dec 2026, under the Hobby plan's 100 MB CLI upload limit. `.vercel/` is gitignored; it holds a copy of the data after `build`. The CLI is pinned to 69.1.0, the version `vercel build` was checked with on this repository; CLI releases have broken prebuilt builds of pnpm monorepos before (vercel/vercel#15204, #17715).

Locally: `pnpm --filter @perpguard/web build` writes the site to `apps/web/out/`; `pnpm web` serves it in development.

## Rebuilding the data from chain

The index is the source of every number, and it can be rebuilt from nothing:

```bash
cp .env.example .env    # Postgres credentials, an Envio HyperSync token (https://docs.envio.dev/docs/HyperSync/api-tokens)
pnpm --filter @perpguard/indexer codegen
ENVIO_PERPGUARD_START_BLOCK=54773010 pnpm --filter @perpguard/indexer start
DATABASE_URL=postgres://<user>:<password>@127.0.0.1:5432/<db> EXPORT_SCHEMA=<the schema Envio wrote> pnpm export:data
```

The full backfill from block 54,773,010 took about 14 hours on a 2-vCPU server in October 2026. HyperSync serves history only while Envio supports the chain; `pnpm verify:logs` checks indexed rows against raw logs from an RPC provider.

An account's fills are read through two indexes Envio does not create (without them a quiet account's fills take over a minute); build them once after a backfill:

```sql
create index concurrently "Trade_maker_id_timestamp_pg" on "Trade" (maker_id, timestamp desc);
create index concurrently "Trade_taker_id_timestamp_pg" on "Trade" (taker_id, timestamp desc);
```

## Where to look in the code

- `apps/indexer/src/handlers/`: the Envio handlers for positions, fills, liquidations, margin and funding.
- `packages/shared/src/analytics/pg.ts`: the SQL reader behind every figure.
- `packages/shared/src/risk/liquidation.ts`: liquidation price and signed buffer, pure functions.
- `packages/shared/src/analytics/exposure.ts`: the ±50% ladder behind the Risk page.
- `packages/shared/src/static/`: the archive's file layout, shared by the export and the site.
- `scripts/export-data/export.ts`: the export.
- `apps/web/src/lib/statusContent.ts`: every figure's method, as Data & Methodology shows it.

## Tests

```bash
pnpm test        # node:test across every package, the indexer and the web app
pnpm typecheck
```

383 tests, all passing on 15 Dec 2026. CI runs both and a clean static build of the site on every push.

## Monad Metropolis

Entered in track 01, Onchain Finance & Trading.

Bounties: Perpl "Best Analytics / Risk Tool", Perpl API, Envio, Dynamic.

How each brief was covered at submission (14 Oct 2026, the `v1-live-bot` version): [docs/submission.md](docs/submission.md)

Built during the hackathon: the first commit is dated 26 Sep 2026, and no commit is dated earlier. The only files that predate it are the ones others wrote, listed under Credits.

## Credits

Built on Envio HyperIndex, Next.js, React, Tailwind CSS, Recharts and viem.

Files in this repository that others wrote:

- **The Perpl Exchange ABI** (`apps/indexer/abis/Exchange.json` and `ExchangeErrors.json`) is from Perpl's [dex-sdk](https://github.com/PerplFoundation/dex-sdk), as published in the `perpl-sdk` 0.2.9 crate. MIT, © 2025 Perpl Foundation; the licence text is beside the files. No other code or types are taken from Perpl's SDK.
- **Token icons** (`apps/web/public/tokens/`) are from two CC0 and MIT icon sets (Cryptocurrency Icons, Trust Wallet assets) and official brand marks used unmodified to identify a token: the projects' own brand pages (Solana, Aave, Lighter) and, for VVV, the token's mark as CoinGecko serves it. Each file's source and terms are in `apps/web/public/tokens/SOURCES.md`.

An AI coding assistant helped write the code, tests and documentation. The research, design, data validation and review are mine.

PerpGuard is not affiliated with or endorsed by Perpl or the Monad Foundation.

Released under the [MIT License](LICENSE).
