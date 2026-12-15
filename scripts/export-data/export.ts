/**
 * pnpm export:data — the archive's data, from the full-history index.
 *
 *   DATABASE_URL=postgres://envio:<password>@127.0.0.1:5433/perpguard_indexer pnpm export:data
 *
 * Reads the Envio index in Postgres (schema EXPORT_SCHEMA, default
 * perpguard_full, read-only session) through the same `PostgresAnalytics`
 * reader the live site served from, with its clock set to the last indexed
 * block's own time, and writes every file the web app reads to
 * apps/web/public/data/ (layout: packages/shared/src/static/files.ts).
 *
 * Also read, never written: fixtures/context-mainnet-final.json (Perpl's last
 * market list: tickers and funding intervals), fixtures/protocol-flows-mainnet.json
 * (the treasury scan; extend it first with `pnpm protocol:flows`), and the
 * chain over MONAD_RPC_URL (default: the network's public RPC) for the last
 * block's timestamp, the Exchange's AUSD balance and the insurance funds.
 * Perpl's API is never called.
 *
 * SAFE TO RE-RUN: everything is written to a temporary directory beside the
 * output and swapped in only when complete, so a failed run leaves the
 * previous export exactly as it was.
 *
 * Optional: EXPORT_OUT (output directory), EXPORT_CONCURRENCY (accounts read
 * at once, default 4), EXPORT_ACCOUNTS (comma-separated ids: a quick partial
 * run for testing, which writes only those account files).
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  ContextSchema,
  PostgresAnalytics,
  TIMEFRAMES,
  TRADER_RANKINGS,
  TvlProbe,
  assessOpenPositions,
  buildRiskSnapshot,
  loadNetworkConfig,
  readMarketInsurance,
  symbolResolver,
  type MarketInsuranceReading,
  type MarketOpenInterest,
  type MarketRiskConfig,
  type Timeframe,
  type TraderList,
  type TraderRanking,
  type TraderRow,
} from '@perpguard/shared';
import { DATA_FILES, pack, type AccountFile, type DataMeta, type TradersFile } from '@perpguard/shared/static';
import { balanceOfAt, blockTimestampMs } from './chain.ts';
import { movementsFromScanFile, reconcileTreasury, treasuryDaysOf, type ScanFile } from './treasury.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = resolve(ROOT, process.env['EXPORT_OUT'] ?? 'apps/web/public/data');
const SCHEMA = process.env['EXPORT_SCHEMA'] ?? 'perpguard_full';
const CONCURRENCY = Number(process.env['EXPORT_CONCURRENCY'] ?? 4);
const ONLY_ACCOUNTS = process.env['EXPORT_ACCOUNTS']?.split(',').map((s) => Number(s.trim())).filter(Number.isSafeInteger);
/** Round trips and fills kept per account, newest first. The whole history stays in the index. */
const ACCOUNT_LIST_LIMIT = 25;
/** The reader's page cap for trader lists. */
const TRADER_PAGE = 200;

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  console.error('DATABASE_URL is not set: point it at the indexer database (see README, "Exporting the data").');
  process.exit(1);
}
if (!/^[a-z_][a-z0-9_]*$/.test(SCHEMA)) throw new Error(`EXPORT_SCHEMA ${JSON.stringify(SCHEMA)} is not a plain schema name`);

const network = loadNetworkConfig('mainnet', process.env);
const rpcUrl = process.env['MONAD_RPC_URL']?.trim() || network.rpcUrl;
const started = Date.now();
const log = (line: string) => console.log(`[export ${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s] ${line}`);

const pool = new pg.Pool({
  connectionString: databaseUrl,
  max: CONCURRENCY + 2,
  // Read-only, on the full-history schema, whatever the URL carries.
  options: `-c search_path=${SCHEMA} -c default_transaction_read_only=on`,
});

// ── where the data ends ──────────────────────────────────────────────────────
const context = ContextSchema.parse(JSON.parse(await readFile(join(ROOT, 'fixtures/context-mainnet-final.json'), 'utf8')));
const contextMarkets = new Map(context.markets.map((m) => [m.id, m]));
const probe = new PostgresAnalytics({ client: pool, chainId: network.chainId, resolveSymbol: () => undefined });
const health = await probe.health();
const block = health.latestProcessedBlock;
if (block === undefined) throw new Error('the index reports no processed block: has the indexer run against this database?');
const blockAtMs = await blockTimestampMs(rpcUrl, block);
// The provider's domain only: an RPC URL's host labels can identify a private endpoint.
log(`index at block ${block.toLocaleString()} (${new Date(blockAtMs).toISOString()}), schema ${SCHEMA}, RPC ${new URL(rpcUrl).host.split('.').slice(-2).join('.')}`);

const analytics = new PostgresAnalytics({
  client: pool,
  chainId: network.chainId,
  resolveSymbol: symbolResolver(context.markets.map((m) => ({ marketId: m.id, symbol: m.size_units }))),
  fundingIntervalSec: (marketId) => contextMarkets.get(marketId)?.funding_interval_sec,
  tvlProbe: new TvlProbe({
    rpcUrl,
    tokenAddress: network.collateralAddress,
    exchangeAddress: network.exchangeAddress,
    collateralDecimals: network.collateralDecimals,
  }),
  // Every window ends at the data's last block, never at the moment of the export.
  now: () => blockAtMs,
});

// ── writing ──────────────────────────────────────────────────────────────────
// Fixed names, so a run that died is cleaned up by the next one (both are git-ignored).
const TMP = `${OUT}.tmp`;
await rm(TMP, { recursive: true, force: true });
let bytes = 0;
let files = 0;
async function write(path: string, payload: unknown): Promise<void> {
  // A bigint becomes a decimal string, as the live API served it: JSON has no bigint, and a number would round micros.
  const text = JSON.stringify(payload, (_key, value) => (typeof value === 'bigint' ? value.toString() : value));
  const full = join(TMP, path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, text);
  bytes += text.length;
  files += 1;
}

// ── markets as the index holds them at its last block ────────────────────────
const marketRows = (
  await pool.query(
    `select id::int as id, symbol, "priceDecimals" as price_decimals, "lotDecimals" as lot_decimals,
            "initMarginFracHdths"::text as init, "maintMarginFracHdths"::text as maint,
            "markPricePNS"::text as mark, "markUpdatedAt" as mark_at
       from "Market" order by id::int`,
  )
).rows as { id: number; symbol: string; price_decimals: number; lot_decimals: number; init: string; maint: string; mark: string | null; mark_at: Date | null }[];
const collateralDecimals = (await analytics.collateralTotalsAtIndexHead()).collateralDecimals;
// The contract's margin fractions are the context's `initial_margin` / `maintenance_margin`, same units (BTC: 1500 / 2500 in both).
const configs = new Map<number, MarketRiskConfig>(
  marketRows.map((m) => [
    m.id,
    {
      marketId: m.id,
      symbol: contextMarkets.get(m.id)?.size_units ?? m.symbol,
      priceDecimals: m.price_decimals,
      lotDecimals: m.lot_decimals,
      collateralDecimals,
      maintenanceMargin: Number(m.maint),
      initialMargin: Number(m.init),
    },
  ]),
);
// The contract's last mark per market: the price every open position is assessed against.
const marks = new Map(
  marketRows
    .filter((m) => m.mark !== null && m.mark_at !== null && BigInt(m.mark) > 0n)
    .map((m) => [m.id, { markPrice: Number(m.mark) / 10 ** m.price_decimals, atMs: m.mark_at!.getTime() }]),
);

// ── protocol-wide files ──────────────────────────────────────────────────────
await write(DATA_FILES.history, await analytics.history());
await write(DATA_FILES.listings, await analytics.marketListings());
await write(DATA_FILES.tvl, await analytics.tvl());
await write(DATA_FILES.leverageBaseline, { ...(await analytics.leverageBaseline()), computedAtMs: blockAtMs });

// Open interest: the index's open lots at its last block × the contract's last mark, one side, for the markets traders could see.
const indexedOi = await analytics.indexedOpenInterest();
const oiMarkets: MarketOpenInterest[] = indexedOi.markets
  .filter((m) => contextMarkets.has(m.marketId) && marks.has(m.marketId))
  .map((m) => {
    const mark = marks.get(m.marketId)!;
    return {
      venue: 'perpl',
      network: 'mainnet',
      marketId: m.marketId,
      symbol: contextMarkets.get(m.marketId)!.size_units,
      openInterestSize: m.lots,
      markPrice: mark.markPrice,
      openInterestNotional: m.lots * mark.markPrice,
      atBlock: indexedOi.block,
      atMs: blockAtMs,
    };
  });
await write(DATA_FILES.openInterest, { markets: oiMarkets, totalNotional: oiMarkets.reduce((s, m) => s + m.openInterestNotional, 0), asOfMs: blockAtMs });
log(`protocol files written (${oiMarkets.length} markets with open interest)`);

// The risk snapshot: every open position at the last block under the price ladder, insurance read from the chain.
const openPositions = await analytics.openPositions();
const insurance = new Map<number, MarketInsuranceReading | { readonly reason: string }>();
for (const id of new Set(openPositions.map((p) => p.position.market.marketId))) {
  if (!configs.has(id)) continue;
  const lookup = await readMarketInsurance(id, { rpcUrl, exchangeAddress: network.exchangeAddress });
  insurance.set(id, lookup.found ? lookup.reading : { reason: lookup.reason });
}
const snapshot = buildRiskSnapshot({
  positions: openPositions,
  configs,
  marks,
  insurance,
  indexerBlock: block,
  indexerBlockAtMs: blockAtMs,
  backstop: await analytics.backstopHistory(),
  nowMs: blockAtMs,
});
const owners = await analytics.knownOwners([...new Set(snapshot.positions.map((p) => p.accountId))]);
await write(DATA_FILES.risk, { ...snapshot, positions: snapshot.positions.map((p) => ({ ...p, address: owners.get(p.accountId) })) });
log(`risk snapshot: ${openPositions.length} open positions`);

// The treasury, and the rebuilt balance checked against the contract at ONE block: the index's, read now
// (a running indexer moves on during the export). The committed scan is extended to exactly that block first
// (resumable, read-only on chain; block times come from the same index), so no movement falls in a gap.
const totals = await analytics.collateralTotalsAtIndexHead();
execFileSync(process.execPath, [join(ROOT, 'apps/indexer/src/scripts/protocol-flows.ts'), '--to', String(totals.block)], {
  stdio: 'inherit',
  env: { ...process.env, INDEXER_DATABASE_URL: databaseUrl, PGOPTIONS: `-c search_path=${SCHEMA} -c default_transaction_read_only=on`, PERPL_MAINNET_RPC_URL: rpcUrl },
});
const scanFile = JSON.parse(await readFile(join(ROOT, 'fixtures/protocol-flows-mainnet.json'), 'utf8')) as ScanFile;
const movements = movementsFromScanFile(scanFile);
const reconciliation = reconcileTreasury({
  atBlock: totals.block,
  depositedCNS: totals.depositedCNS,
  withdrawnCNS: totals.withdrawnCNS,
  contractCNS: await balanceOfAt(rpcUrl, totals.collateralToken, network.exchangeAddress, totals.block),
  movements,
  scannedThroughBlock: scanFile.scannedThroughBlock,
  collateralDecimals: totals.collateralDecimals,
  checkedAtMs: Date.now(),
});
if (reconciliation === undefined) log(`WARNING: the treasury scan ends at block ${scanFile.scannedThroughBlock}, before the index's ${totals.block}. Exported without a reconciliation.`);
else if (!reconciliation.withinExpected) log(`WARNING: rebuilt balance is ${reconciliation.gapAusd} AUSD off the contract at block ${totals.block}, outside the known 27.70 ± 1`);
await write(
  DATA_FILES.treasury,
  treasuryDaysOf(movements, { throughBlock: scanFile.scannedThroughBlock, scannedAtMs: Date.now(), intervalMs: 0, ...(reconciliation === undefined ? {} : { reconciliation }) }, totals.collateralDecimals),
);

// ── per window ───────────────────────────────────────────────────────────────
async function allPages(t: Timeframe, ranking: TraderRanking): Promise<{ readonly first: TraderList; readonly rows: TraderRow[] }> {
  const first = await analytics.traders(t, { ranking, limit: TRADER_PAGE, offset: 0 });
  const rows = [...first.rows];
  while (rows.length < first.total) {
    const page = await analytics.traders(t, { ranking, limit: TRADER_PAGE, offset: rows.length });
    if (page.rows.length === 0) break;
    rows.push(...page.rows);
  }
  return { first, rows };
}

for (const t of TIMEFRAMES) {
  await write(DATA_FILES.metrics(t), await analytics.protocolMetrics(t));
  await write(DATA_FILES.series(t), await analytics.dailySeries(t));
  await write(DATA_FILES.seriesByMarket(t), await analytics.dailySeriesByMarket(t));
  await write(DATA_FILES.markets(t), await analytics.marketBreakdown(t));
  await write(DATA_FILES.fundingSeries(t), await analytics.fundingSeries(t));
  await write(DATA_FILES.liquidationSummary(t), await analytics.liquidationSummary(t));
  await write(DATA_FILES.traderSummary(t), await analytics.traderSummary(t));

  const liquidations = [];
  for (let offset = 0; ; ) {
    const page = await analytics.liquidations(t, { limit: TRADER_PAGE, offset });
    liquidations.push(...page);
    offset += page.length;
    if (page.length === 0) break;
  }
  await write(DATA_FILES.liquidations(t), pack(liquidations));

  // Each board as the SQL ordered it; every row once. ROI is lifetime, so it is exported with All only.
  const rows = new Map<number, TraderRow>();
  const boards: Partial<Record<TraderRanking, { ids: number[]; belowFloor: number | undefined }>> = {};
  let window: TradersFile['window'] | undefined;
  for (const ranking of TRADER_RANKINGS) {
    if (ranking === 'roi' && t !== 'all') continue;
    const { first, rows: listed } = await allPages(t, ranking);
    if (ranking === 'volume') window = first.window;
    for (const r of listed) rows.set(r.accountId, r);
    boards[ranking] = { ids: listed.map((r) => r.accountId), belowFloor: first.belowFloor };
  }
  await write(DATA_FILES.traders(t), { window: window!, rows: pack([...rows.values()]), boards } satisfies TradersFile);
  log(`${t}: ${liquidations.length} liquidations, ${rows.size} traders`);
}

// ── accounts ─────────────────────────────────────────────────────────────────
const owned = (await pool.query(`select id::bigint as id, owner from "Trader" order by id::bigint`)).rows as { id: string; owner: string | null }[];
await write(DATA_FILES.wallets, pack(owned.filter((o) => o.owner !== null).map((o) => ({ address: o.owner!, accountId: Number(o.id) }))));

const ids = ONLY_ACCOUNTS ?? owned.map((o) => Number(o.id));
let done = 0;
let written = 0;
const queue = [...ids];
async function worker(): Promise<void> {
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    const profile = await analytics.walletByAccountId(id);
    if (profile !== undefined) {
      const [days, roundTrips, fills, insights] = await Promise.all([
        analytics.traderDays(id, 'all'),
        analytics.roundTrips(id, { limit: ACCOUNT_LIST_LIMIT }),
        analytics.accountFills(id, { limit: ACCOUNT_LIST_LIMIT }),
        analytics.walletInsightFacts(id),
      ]);
      const assessed = assessOpenPositions(profile.openPositions, configs, marks);
      const used = assessed.map((a) => a.markAtMs).filter((ms): ms is number => ms !== undefined);
      await write(DATA_FILES.account(id), {
        profile,
        positions: { positions: assessed, asOfMs: used.length === 0 ? undefined : Math.min(...used) },
        days: pack(days),
        roundTrips: pack(roundTrips),
        fills: pack(fills.fills),
        moreFills: fills.hasMore,
        insights,
      } satisfies AccountFile);
      written += 1;
    }
    done += 1;
    if (done % 250 === 0) log(`accounts: ${done} of ${ids.length}`);
  }
}
await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, () => worker()));
log(`accounts: ${written} files for ${ids.length} accounts`);

const meta: DataMeta = {
  chainId: network.chainId,
  block,
  blockAtMs,
  startBlock: health.startBlock,
  eventsProcessed: health.eventsProcessed,
  exportedAtMs: Date.now(),
  accounts: written,
  accountListLimit: ACCOUNT_LIST_LIMIT,
};
await write(DATA_FILES.meta, meta);
await pool.end();

// ── swap in ──────────────────────────────────────────────────────────────────
const OLD = `${OUT}.old`;
await rm(OLD, { recursive: true, force: true });
await rename(OUT, OLD).catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'ENOENT') throw error;
});
await rename(TMP, OUT);
await rm(OLD, { recursive: true, force: true });
log(`done: ${files} files, ${(bytes / 1e6).toFixed(1)} MB in ${OUT}; data up to block ${block.toLocaleString()}, ${new Date(blockAtMs).toISOString()}`);
