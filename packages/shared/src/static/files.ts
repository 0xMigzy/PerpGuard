/**
 * THE ARCHIVE'S FILE LAYOUT. `pnpm export:data` writes these files under
 * `apps/web/public/data/`, and the web app reads nothing else. One module
 * names every path and every shape, so the writer and the reader cannot drift.
 *
 * Every windowed figure was computed by the same Postgres reader the live site
 * used (`PostgresAnalytics`), with its clock set to the timestamp of the last
 * block the index had processed (`DataMeta.blockAtMs`). "24h" is the last 24
 * hours OF THE DATA, not of the day someone reads the page.
 */
import type {
  AccountFill,
  AssessedPositions,
  RoundTrip,
  Timeframe,
  TraderDayPoint,
  TraderRanking,
  TraderRow,
  TraderWindow,
  WalletInsightFacts,
  WalletMatch,
  WalletProfile,
} from '../analytics/types.ts';
import type { Packed } from './pack.ts';

/** `meta.json`: where the data ends, and how it was exported. */
export interface DataMeta {
  readonly chainId: number;
  /** The last block the index had processed when the export ran. */
  readonly block: number;
  /** That block's own timestamp, from the chain. Every window ends here. */
  readonly blockAtMs: number;
  /** The index's first block: the Exchange's deployment. */
  readonly startBlock: number | undefined;
  readonly eventsProcessed: number | undefined;
  readonly exportedAtMs: number;
  /** How many accounts have a file under `accounts/`. */
  readonly accounts: number;
  /** The most round trips and fills kept per account, newest first. */
  readonly accountListLimit: number;
}

/** `accounts/<id>.json`: one account's whole page. */
export interface AccountFile {
  readonly profile: WalletProfile;
  /** Open positions at the last indexed block, against each market's last on-chain mark. */
  readonly positions: AssessedPositions;
  /** Every UTC day the account was active, oldest first. A window is a filter over these. */
  readonly days: Packed<TraderDayPoint>;
  /** Newest first, at most `DataMeta.accountListLimit`. `profile.performance.roundTrips` is the total. */
  readonly roundTrips: Packed<RoundTrip>;
  /** Newest first, at most `DataMeta.accountListLimit`. */
  readonly fills: Packed<AccountFill>;
  readonly moreFills: boolean;
  readonly insights: WalletInsightFacts | undefined;
}

/** One leaderboard: who is on it, in its preset order. */
export interface TraderBoard {
  readonly ids: readonly number[];
  /** Traders the round-trip floor left out; undefined where no floor applies. */
  readonly belowFloor: number | undefined;
}

/**
 * `<t>/traders.json`: every account any board of the window lists, once, and
 * each board as the ids it holds. ROI is lifetime whatever the window, so its
 * board lives only in `all/traders.json`.
 */
export interface TradersFile {
  readonly window: TraderWindow;
  readonly rows: Packed<TraderRow>;
  readonly boards: Readonly<Partial<Record<TraderRanking, TraderBoard>>>;
}

/** `wallets.json`: every recorded owner, for the address search. */
export type WalletsFile = Packed<WalletMatch>;

/** The paths, relative to the data directory. */
export const DATA_FILES = {
  meta: 'meta.json',
  history: 'history.json',
  listings: 'listings.json',
  openInterest: 'open-interest.json',
  tvl: 'tvl.json',
  risk: 'risk.json',
  treasury: 'treasury.json',
  leverageBaseline: 'leverage-baseline.json',
  wallets: 'wallets.json',
  metrics: (t: Timeframe) => `${t}/metrics.json`,
  series: (t: Timeframe) => `${t}/series.json`,
  seriesByMarket: (t: Timeframe) => `${t}/series-markets.json`,
  markets: (t: Timeframe) => `${t}/markets.json`,
  fundingSeries: (t: Timeframe) => `${t}/funding-series.json`,
  liquidations: (t: Timeframe) => `${t}/liquidations.json`,
  liquidationSummary: (t: Timeframe) => `${t}/liquidation-summary.json`,
  traders: (t: Timeframe) => `${t}/traders.json`,
  traderSummary: (t: Timeframe) => `${t}/trader-summary.json`,
  account: (accountId: number) => `accounts/${accountId}.json`,
} as const;

const DAY_MS = 86_400_000;
const SPAN_MS: Readonly<Record<Timeframe, number | undefined>> = { '24h': DAY_MS, '7d': 7 * DAY_MS, '30d': 30 * DAY_MS, all: undefined };

/**
 * An account's days inside a window ending at `endMs`: every UTC day from the
 * one the window starts in. The same filter the reader's `traderDays` applies
 * in SQL, so a window read from the file equals the window the live API served.
 */
export function daysInWindow<T extends { readonly dayMs: number }>(days: readonly T[], timeframe: Timeframe, endMs: number): T[] {
  const span = SPAN_MS[timeframe];
  if (span === undefined) return [...days];
  const from = Math.floor((endMs - span) / DAY_MS) * DAY_MS;
  return days.filter((d) => d.dayMs >= from);
}
