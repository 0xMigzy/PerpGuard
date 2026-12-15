/**
 * The /status page's content: the methodology, read from the code that computes
 * each figure (each entry names it in `code`), and the archive's own facts,
 * read from its exported files. PURE: the view fetches, this words.
 *
 * Every input is a static file under /data/. A field nothing in the archive
 * can answer says so; nothing here is guessed.
 */
import type { DataMeta } from '@perpguard/shared/static';
import type { HistoryCurve, ProtocolMetrics, ProtocolTreasuryDays } from '@perpguard/shared';
import { formatCount, formatDayLong, formatUtcExact } from './format.ts';
import { INDEX_START_BLOCK, INDEX_START_LABEL, REBUILD_DOC_URL, TRADING_ENDED_LABEL } from './methodology.ts';
import { NOT_AVAILABLE, unavailable, value, type DataSourceRow, type MethodSectionId, type MetricMethod, type StatusField } from './status.ts';

/** What the view has fetched. Any of it may be missing; a missing input is said, never guessed. */
export interface StatusInputs {
  readonly meta?: DataMeta | undefined;
  readonly history?: HistoryCurve | undefined;
  /** The All-window metrics. */
  readonly metricsAll?: ProtocolMetrics | undefined;
  readonly treasury?: ProtocolTreasuryDays | undefined;
}

const blockAt = (block: number, atMs: number): string => `block ${formatCount(block)} (${formatUtcExact(atMs)})`;

// ── the archive ─────────────────────────────────────────────────────────────

export function aboutFields(i: StatusInputs): readonly StatusField[] {
  const m = i.meta;
  return [
    {
      label: 'Trading ended',
      value: value(`Perpl ended trading on ${TRADING_ENDED_LABEL}. This site is a static archive of its on-chain history: nothing on it updates, and nothing on it can trade.`),
    },
    {
      label: 'Data up to',
      value:
        m === undefined
          ? NOT_AVAILABLE
          : value(
              `A static export of the full-history index, from the Exchange's deployment block ${formatCount(m.startBlock ?? INDEX_START_BLOCK)} to ${blockAt(m.block, m.blockAtMs)}. Every window ends there: "24h" is the last 24 hours of the data, not of today.`,
            ),
    },
    { label: 'Exported', value: m === undefined ? NOT_AVAILABLE : value(formatUtcExact(m.exportedAtMs)) },
    {
      label: 'Account pages',
      value:
        m === undefined
          ? NOT_AVAILABLE
          : value(
              `${formatCount(m.accounts)} accounts have a page. Each keeps its latest ${formatCount(m.accountListLimit)} round trips and its latest ${formatCount(m.accountListLimit)} fills; its totals cover its whole history.`,
            ),
    },
    {
      label: 'Rebuilding the data',
      value: value(`Every file can be rebuilt from the chain: index the Exchange with the repository's indexer, then run \`pnpm export:data\`. Steps in the README on GitHub.`, { href: REBUILD_DOC_URL }),
    },
  ];
}

export function coverageFields(i: StatusInputs): readonly StatusField[] {
  const m = i.meta;
  const startBlock = m?.startBlock ?? i.history?.startBlock ?? INDEX_START_BLOCK;
  return [
    { label: 'Network', value: m === undefined ? value('Monad mainnet') : value(`Monad mainnet (chain ${m.chainId})`) },
    {
      label: 'Coverage start',
      value: value(`Block ${formatCount(startBlock)}, ${i.history?.startsAtMs === undefined ? INDEX_START_LABEL : formatDayLong(i.history.startsAtMs)}: the Perpl Exchange's deployment block on Monad mainnet`),
    },
    { label: 'Coverage end', value: m === undefined ? NOT_AVAILABLE : value(`Block ${formatCount(m.block)}, ${formatUtcExact(m.blockAtMs)}: the last block the index had processed at export`) },
    { label: 'Indexed blocks', value: m === undefined ? NOT_AVAILABLE : value(formatCount(m.block - startBlock + 1), { title: 'The last block minus the start block, plus one.' }) },
    {
      label: 'Total events',
      value:
        m?.eventsProcessed === undefined
          ? NOT_AVAILABLE
          : value(`About ${(m.eventsProcessed / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 })} million processed`, {
              title: "The indexer's own counter (Envio's num_events_processed). It is stored as a single-precision number, so it is approximate to about seven significant figures.",
            }),
    },
    {
      label: 'Missing events',
      value: unavailable('No gap check runs in the archive. The index is verified offline against the chain logs (`pnpm verify:logs`).'),
    },
  ];
}

export function sourceRows(i: StatusInputs): readonly DataSourceRow[] {
  const m = i.meta;
  const net = value('Monad mainnet');
  const scan = i.treasury?.scan;
  return [
    {
      name: 'Envio HyperIndex',
      type: value('Event indexer (HyperSync)'),
      network: net,
      collected: value('Every event of the Perpl Exchange proxy: fills, positions, liquidations, funding settlements, deposits and withdrawals, market listings, mark updates'),
      readThrough: m === undefined ? NOT_AVAILABLE : value(`Block ${formatCount(m.block)}, ${formatUtcExact(m.blockAtMs)}`),
    },
    {
      name: 'Monad RPC',
      type: value('JSON-RPC'),
      network: net,
      collected: value("Read once, at export: the last block's timestamp, the Exchange's AUSD balance and each market's insurance fund"),
      readThrough: m === undefined ? NOT_AVAILABLE : value(`At export, ${formatUtcExact(m.exportedAtMs)}`),
    },
    {
      name: 'Perpl API',
      type: value('Public HTTPS API (GET /v1/pub/context)'),
      network: net,
      collected: value("Perpl's last market list, saved before trading ended: the tickers traders saw and each market's funding interval. Prices and open interest come from the index, not from the API"),
      readThrough: value('A saved copy (fixtures/context-mainnet-final.json)'),
    },
    {
      name: 'Perpl Exchange contract (direct reads)',
      type: value('Contract calls and log scans over the RPC'),
      network: net,
      collected: value("The protocol treasury's own deposits and withdrawals (not indexed), used to rebuild the exchange balance, and the reconciliation against the contract's balance"),
      readThrough: scan?.throughBlock === undefined ? NOT_AVAILABLE : value(`Scanned through block ${formatCount(scan.throughBlock)}`),
    },
  ];
}

export function conventionFields(i: StatusInputs): readonly StatusField[] {
  const end = i.meta === undefined ? 'the end of the data' : `the end of the data (${formatUtcExact(i.meta.blockAtMs)})`;
  return [
    {
      label: 'Time windows',
      value: value(
        `24H, 7D and 30D are ROLLING: the last 24 hours, 7 days or 30 days up to ${end}. A figure that can only be summed from whole UTC days (trader P&L, round trips, money in and out, fees) says so on its label's hover: "the last 7 whole UTC days and the day the data ends on". All runs from the index start, ${INDEX_START_LABEL}.`,
      ),
    },
    { label: 'Currency', value: value('Every amount is in AUSD, a dollar stablecoin and the collateral of every Perpl market (6 decimals). "$" on the site means AUSD.') },
    { label: 'Rounding', value: value('Figures are shortened for display ("1.2M"); hover a figure for its exact amount where one is shown.') },
  ];
}

export function qualityFields(i: StatusInputs): readonly StatusField[] {
  const r = i.metricsAll?.rescues;
  const rec = i.treasury?.scan.reconciliation;
  return [
    {
      label: 'Completeness',
      value:
        r === undefined
          ? NOT_AVAILABLE
          : value(`The index starts at the Exchange's deployment block, so every liquidation can be judged: ${formatCount(r.judgeableCount)} of ${formatCount(r.judgeableCount + r.unknownCount)} since launch.`),
    },
    {
      label: 'Accuracy',
      value:
        rec === undefined
          ? NOT_AVAILABLE
          : value(
              `The exchange balance rebuilt from indexed events is ${rec.gapAusd.toLocaleString('en-US', { maximumFractionDigits: 2 })} AUSD from the contract's own balance at block ${formatCount(rec.atBlock)} (${rec.withinExpected ? 'the known, unexplained gap' : 'OUTSIDE the known gap'}).`,
              { tone: rec.withinExpected ? 'ok' : 'warn' },
            ),
    },
    {
      label: 'Known limitations',
      value: value(
        'No order-book depth or intraday candles. Risk shocks are static. Trade results per round trip are before trading fees (fees are recorded per account per day). Funding across traders in AUSD is not computed: it needs each side’s open interest at every settlement.',
      ),
    },
    {
      label: 'Missing data',
      value: value(
        'The indexed fill has no taker side; where a fill shows a direction, it is read from the same transaction’s position event, and left blank when it has no single answer. About 6% of fills have no paired taker. Per-position fees are not recorded. The amount a liquidation credits back to the account is emitted but not stored.',
      ),
    },
    {
      label: 'Validation checks',
      value: value(
        'At export, the exchange balance rebuilt from events is reconciled against the contract’s own balance at the last indexed block. Offline: the index is checked against the raw chain logs, and the funding unit, open interest history and skew were measured against the venue while Perpl was trading.',
      ),
    },
  ];
}

export const DISCLAIMER_FIELDS: readonly StatusField[] = [
  {
    label: 'Data accuracy',
    value: value('Every figure is derived from public on-chain events and can be wrong. Check the source before relying on a number.'),
  },
  { label: 'Financial disclaimer', value: value('Nothing here is financial advice. Past results do not predict returns. Leveraged perpetuals can lose more than a position’s margin.') },
  { label: 'Protocol affiliation', value: value('Unofficial analytics. Not affiliated with or endorsed by Perpl or the Monad Foundation.') },
  { label: 'Report an issue', value: value('Open an issue at github.com/0xMigzy/PerpGuard/issues') },
];

// ── methodology ─────────────────────────────────────────────────────────────

const ROLLING = value('Rolling: the last 24 hours, 7 days or 30 days of the data, or All (since Feb 11, 2026)');
const WHOLE_DAYS = value('Whole UTC days from the window’s first day through the day the data ends on, or All');
const AT_END = value('At the last indexed block: a level, not a window');

export function methodology(): Record<MethodSectionId, readonly MetricMethod[]> {
  return {
    'trading-metrics': [
      {
        name: 'Trading volume',
        definition: value('The notional of every fill in the window, each match counted once.'),
        calculation: value('Sum of each fill’s notional (size × fill price, in AUSD). Whole UTC days inside the window come from per-day fill sums, the two partial edges are read fill by fill: the same rows as one scan.'),
        dataSource: value('Indexed fills (Trade) from the Perpl Exchange’s events'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts PostgresAnalytics.protocolMetrics → #windowTotals (WINDOW_TOTALS_SQL, DAY_TOTALS_SQL); windowSplit.ts',
      },
      {
        name: 'Open interest',
        definition: value('Open positions on ONE side of the book at the mark: every long lot is matched by a short lot, so one side is the open interest.'),
        calculation: value('Per market, the index’s open lots at the last indexed block × the contract’s last mark, summed across markets. The history chart is the index’s cumulative lots at each day’s close × that day’s close mark.'),
        dataSource: value('The index: open lots and the contract’s mark updates'),
        timeWindow: AT_END,
        code: 'scripts/export-data/export.ts (open interest); packages/shared/src/analytics/pg.ts indexedOpenInterest; apps/web/src/lib/oiHistory.ts',
      },
      {
        name: 'Trades',
        definition: value('The number of fills in the window.'),
        calculation: value('A count of indexed fills, with the same whole-day and edge split as volume.'),
        dataSource: value('Indexed fills (Trade)'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts #windowTotals (WINDOW_TOTALS_SQL)',
      },
      {
        name: 'Active traders',
        definition: value('Distinct accounts with at least one fill, as maker or taker. An account trading three markets is one trader.'),
        calculation: value('Whole UTC days from the per-account day rows with a fill, the edges from the fills themselves, de-duplicated across both.'),
        dataSource: value('Indexed fills (Trade) and per-account days (TraderDay)'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts ACTIVE_TRADERS_SQL via #windowTotals',
      },
      {
        name: 'Funding rates',
        definition: value('The rate one side pays the other at each settlement. Positive means longs pay shorts. Perpl settles about every 43 minutes.'),
        calculation: value('Each settlement’s stored rate ÷ 1,000 = percent per settlement. Tables show the mean per settlement over the window and the latest; the heatmap averages per UTC day (per week at All). APR = the current rate × settlements a year, simple, not compounded, assuming the rate holds.'),
        dataSource: value('Indexed funding settlements (FundingEvent); the interval from the Perpl API, else measured'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts funding, fundingSeries; map.ts fundingUnitsToPct; apps/web/src/lib/funding.ts aprPct',
        modelled: 'APR is the current rate projected over a year, not a forecast.',
      },
      {
        name: 'Trading fees',
        definition: value('Maker plus taker fees paid on Perpl.'),
        calculation: value('The sum of each market’s daily fee total. Taker fees have no finer timestamp than the UTC day, so this is the only exact total. The rolling maker-only part is shown separately as maker fees.'),
        dataSource: value('Indexed per-market days (MarketDay)'),
        timeWindow: WHOLE_DAYS,
        code: 'packages/shared/src/analytics/pg.ts #metricsOver (FEES_SQL), #fees',
      },
    ],
    'trader-metrics': [
      {
        name: 'Realised PnL',
        definition: value('Profit or loss locked in when a position is reduced or closed. Funding is kept separately.'),
        calculation: value('Summed from the account’s day rows; per round trip from the position. Computed by the indexer from the Exchange’s position events.'),
        dataSource: value('Indexed positions and per-account days (Position, TraderDay)'),
        timeWindow: WHOLE_DAYS,
        code: 'packages/shared/src/analytics/pg.ts traderDays (TRADER_DAYS_SQL), roundTrips',
      },
      {
        name: 'Unrealised PnL',
        definition: value('The profit or loss an open position would have realised at the last mark in the data.'),
        calculation: value('side × size × (mark − entry), with side +1 for a long and −1 for a short.'),
        dataSource: value('Open positions from the index, priced at the contract’s last mark'),
        timeWindow: AT_END,
        code: 'packages/shared/src/risk/liquidation.ts unrealizedPnlCNS; risk/metrics.ts positionMetrics',
      },
      {
        name: 'Net PnL',
        definition: value('Realised PnL plus funding, less trading fees (maker and taker).'),
        calculation: value('realised + funding − fees, one definition in the indexer, summed over the account’s UTC days. Round-trip results, win rate and profit factor are BEFORE fees and are labelled so.'),
        dataSource: value('Indexed per-account days (TraderDay)'),
        timeWindow: WHOLE_DAYS,
        code: 'apps/indexer/src/lib/entities.ts netPnl; packages/shared/src/analytics/pg.ts TRADER_SOURCE_WINDOW',
      },
      {
        name: 'Profitable traders',
        definition: value('Accounts with at least one closed round trip whose net PnL (after fees and funding) is above zero.'),
        calculation: value('Counted among accounts with a fill in the window, over whole UTC days, shown as "x of y".'),
        dataSource: value('Indexed per-account days (TraderDay)'),
        timeWindow: WHOLE_DAYS,
        code: 'packages/shared/src/analytics/pg.ts traderSummarySql',
      },
      {
        name: 'Average PnL',
        definition: unavailable('PerpGuard computes no average PnL. The trader summary computes a median net PnL (withheld under 10 traders), which no page shows.'),
        calculation: NOT_AVAILABLE,
        dataSource: NOT_AVAILABLE,
        timeWindow: NOT_AVAILABLE,
        code: 'packages/shared/src/analytics/pg.ts traderSummarySql (median_pnl)',
      },
      {
        name: 'Trader rankings',
        definition: value('Top PnL and Top losses (net PnL, at least 10 round trips), Volume, Liquidated (accounts liquidated in the window) and Flows (largest net money in or out).'),
        calculation: value('Each board is one ordering of the per-account figures. Win rate and profit factor are withheld under 10 round trips. ROI is lifetime net PnL over lifetime deposits, withheld under 100 AUSD deposited.'),
        dataSource: value('Indexed per-account days and liquidations (TraderDay, Liquidation)'),
        timeWindow: value('Whole UTC days for P&L and flows; at 24H, volume, trades and liquidations are the rolling 24 hours'),
        code: 'packages/shared/src/analytics/pg.ts TRADER_RANKING, tradersSql, TRADER_SOURCE_24H',
      },
    ],
    'liquidation-metrics': [
      {
        name: 'Total liquidations',
        definition: value('Positions closed by the Exchange’s liquidation, in the window.'),
        calculation: value('A count of indexed liquidations.'),
        dataSource: value('Indexed liquidations (Liquidation)'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts LIQUIDATION_SQL via #metricsOver',
      },
      {
        name: 'Liquidation value',
        definition: value('The notional liquidated: each liquidation’s size × its execution price, summed.'),
        calculation: value('Sum of each liquidation’s notional. Margin lost (the drop in the position’s deposit) is shown per row and is not a loss of money: part of it is credited back to the account.'),
        dataSource: value('Indexed liquidations (Liquidation)'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts LIQUIDATION_SQL (notional); apps/indexer/src/handlers/liquidations.ts',
      },
      {
        name: 'Preventable liquidations',
        definition: value('"Rescuable": the trader’s free AUSD at the moment of liquidation would have covered the top-up that kept the position above maintenance margin.'),
        calculation: value('Free balance before ≥ margin to survive > 0, where margin to survive is the collateral that would have kept the position exactly at maintenance at the mark it was liquidated at. A position whose entry price the index never saw cannot be judged and is excluded from the denominator.'),
        dataSource: value('Indexed liquidations and the account’s free balance'),
        timeWindow: ROLLING,
        code: 'apps/indexer/src/handlers/liquidations.ts (wasRescuable); packages/shared/src/risk/liquidation.ts marginToSurviveCNS',
        modelled: 'A counterfactual: it assumes the trader would have added the margin in time.',
      },
      {
        name: 'Preventable value',
        definition: value('"Potentially avoidable losses": the realised loss (P&L plus funding) of the rescuable liquidations.'),
        calculation: value('Summed once per event; trading and liquidation fees are left out, so it understates. A top-up keeps the position open; it does not undo the price move.'),
        dataSource: value('Indexed liquidations (Liquidation)'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts LIQUIDATION_SQL (rescuable_loss)',
        modelled: 'A counterfactual over the rescuable set.',
      },
      {
        name: 'Liquidation thresholds',
        definition: value('The mark at which a position is liquidated: where its margin falls to the market’s maintenance requirement. Perpl margin is isolated, per position.'),
        calculation: value('Maintenance = entry price × size ÷ the market’s maintenance leverage; liquidation price = entry + side × (maintenance − deposit − funding) ÷ size.'),
        dataSource: value('Indexed positions; maintenance margin per market from the contract'),
        timeWindow: AT_END,
        code: 'packages/shared/src/risk/liquidation.ts maintenanceMarginCNS, liquidationPricePNS',
      },
    ],
    'risk-methodology': [
      {
        name: 'Long/short exposure',
        definition: value('The long side’s share of the isolated margin open on a market, with the number of positions on each side beside it. Never notional: on an order book open size is equal on both sides by construction.'),
        calculation: value('Long margin ÷ (long + short margin), over the index’s open positions.'),
        dataSource: value('Indexed open positions (Position)'),
        timeWindow: AT_END,
        code: 'packages/shared/src/analytics/pg.ts MARKET_BREAKDOWN_SQL (long_margin, short_margin)',
      },
      {
        name: 'Liquidation ladder',
        definition: value('Every open position re-priced at each step from −50% to +50% of the mark, in 0.5% steps, and counted as liquidated when it is then past maintenance.'),
        calculation: value('The risk engine’s own position maths applied at the shocked mark, once per position per rung. A fall closes longs and a rise closes shorts; no figure adds the two.'),
        dataSource: value('Indexed open positions, priced at each contract’s last mark with its margin parameters; insurance balances read from the contract at export'),
        timeWindow: AT_END,
        code: 'packages/shared/src/analytics/exposure.ts buildRiskSnapshot, LADDER_MOVES',
        modelled: 'A static price shock.',
      },
      {
        name: 'Stress test',
        definition: value('The ladder’s ±5% and ±10% rungs: positions, notional and loss beyond collateral each move would liquidate, one direction at a time.'),
        calculation: value('Read off the same ladder. "All markets" assumes every market moves together, the worst case rather than the likely one.'),
        dataSource: value('As the ladder'),
        timeWindow: AT_END,
        code: 'packages/shared/src/analytics/exposure.ts buildRiskSnapshot',
        modelled: 'A static shock; it does not model the path, funding, keeper timing or the book.',
      },
      {
        name: 'Positions at risk',
        definition: value('Each open position with the least adverse move that liquidates it; the largest exposed are listed.'),
        calculation: value('The first rung, in the position’s adverse direction, at which it is past maintenance.'),
        dataSource: value('As the ladder'),
        timeWindow: AT_END,
        code: 'packages/shared/src/analytics/exposure.ts buildRiskSnapshot (positions)',
      },
      {
        name: 'Price impact assumptions',
        definition: unavailable('Not modelled. The index has no order book, so no figure estimates slippage or whether the book could absorb a liquidation; every Risk figure is exposure, not realised loss.'),
        calculation: NOT_AVAILABLE,
        dataSource: NOT_AVAILABLE,
        timeWindow: NOT_AVAILABLE,
        code: 'packages/shared/src/analytics/exposure.ts RISK_STATEMENTS',
      },
    ],
    'capital-flow': [
      {
        name: 'Deposits',
        definition: value('AUSD deposited into Perpl accounts in the window.'),
        calculation: value('Sum and count of indexed deposits.'),
        dataSource: value('Indexed collateral flows (CollateralFlow)'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts COLLATERAL_FLOW_SQL via #metricsOver',
      },
      {
        name: 'Withdrawals',
        definition: value('AUSD withdrawn from Perpl accounts in the window.'),
        calculation: value('Sum and count of indexed withdrawals.'),
        dataSource: value('Indexed collateral flows (CollateralFlow)'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts COLLATERAL_FLOW_SQL',
      },
      {
        name: 'Net capital flow',
        definition: value('Deposits minus withdrawals. Not a change in balance, which also moves on P&L, funding, fees and liquidations.'),
        calculation: value('deposited − withdrawn over the same rows.'),
        dataSource: value('Indexed collateral flows (CollateralFlow)'),
        timeWindow: ROLLING,
        code: 'packages/shared/src/analytics/pg.ts #flowStats',
      },
      {
        name: 'Unique accounts',
        definition: value('Perpl accounts opened since launch.'),
        calculation: value('Accounts counted by the month they were created, summed.'),
        dataSource: value('Indexed accounts (Trader.createdAt)'),
        timeWindow: value('All: since Feb 11, 2026'),
        code: 'packages/shared/src/analytics/pg.ts HISTORY_ACCOUNTS_SQL via history()',
      },
      {
        name: 'Since-launch totals',
        definition: value('Volume, trades, deposits, withdrawals and liquidations from the Exchange’s deployment to the end of the data; and the exchange balance rebuilt forward from launch.'),
        calculation: value('The All window of the same queries. The balance is indexed deposits − withdrawals + the protocol treasury’s own deposits − withdrawals, reconciled against the contract at one block.'),
        dataSource: value('The index, and a scan of the treasury’s own events over the RPC'),
        timeWindow: value('All: since Feb 11, 2026'),
        code: 'packages/shared/src/analytics/pg.ts protocolMetrics("all"); scripts/export-data/treasury.ts; apps/web/src/lib/exchangeBalance.ts rebuiltBalance',
      },
    ],
  };
}
