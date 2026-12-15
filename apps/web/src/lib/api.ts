/**
 * The only way a page gets a number: the archive's JSON files under
 * `/data/`, written by `pnpm export:data` (`packages/shared/src/static/`).
 * There is no backend. Every call is a fetch of a static file, read once per
 * visit and kept in memory; lists are paged and sorted here, from the whole
 * exported list, so a page asks the same questions it asked the live API.
 */
import type {
  AccountFill,
  AccountFillsPage,
  AssessedPositions,
  DailyPoint,
  HistoryCurve,
  LeverageBaseline,
  LiquidationRecord,
  LiquidationSummary,
  MarketBreakdown,
  MarketDailySeries,
  MarketFundingSeries,
  MarketListing,
  MarketOpenInterest,
  ProtocolMetrics,
  ProtocolTreasuryDays,
  RiskSnapshot,
  RoundTrip,
  SortDirection,
  Timeframe,
  TraderDayPoint,
  TraderList,
  TraderRanking,
  TraderSummary,
  TvlReading,
  WalletInsightFacts,
  WalletLookup,
  WalletMatch,
  WalletProfile,
} from '@perpguard/shared';
import { DATA_FILES, daysInWindow, listTraders, unpack, type AccountFile, type DataMeta, type Packed, type TradersFile, type WalletsFile } from '@perpguard/shared/static';

/** A file's payload. The name is kept from the live API's envelope; the archive has nothing else to carry. */
export interface Envelope<T> {
  readonly data: T;
}

export interface OpenInterestPayload {
  readonly markets: readonly MarketOpenInterest[];
  readonly totalNotional: number;
  readonly asOfMs: number | undefined;
}

export interface WalletSearchPayload {
  readonly query: string;
  readonly matches: readonly WalletMatch[];
  /** The most listed, so the page can say "the first N". */
  readonly limit: number;
}

export class ApiError extends Error {
  constructor(
    readonly path: string,
    readonly status: number | undefined,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** A plain message a page can show. Never a stack trace. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

const DATA = '/data/';
const SEARCH_LIMIT = 20;

const loaded = new Map<string, Promise<unknown>>();

/** One fetch per file per visit. A failure is not kept, so the next ask tries again. */
function file<T>(path: string): Promise<T> {
  let pending = loaded.get(path);
  if (pending === undefined) {
    pending = fetchJson(path);
    loaded.set(path, pending);
    pending.catch(() => loaded.delete(path));
  }
  return pending as Promise<T>;
}

async function fetchJson(path: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${DATA}${path}`, { headers: { accept: 'application/json' } });
  } catch {
    throw new ApiError(path, undefined, 'the archived data could not be fetched; check the connection and reload.');
  }
  if (response.status === 404) throw new ApiError(path, 404, `${path} is not in the archive.`);
  if (!response.ok) throw new ApiError(path, response.status, `${path} could not be loaded (HTTP ${response.status}).`);
  try {
    return await response.json();
  } catch {
    throw new ApiError(path, response.status, `${path} is not valid JSON.`);
  }
}

const unpacked = new WeakMap<object, unknown[]>();
function rows<T>(packed: Packed<T>): T[] {
  let out = unpacked.get(packed) as T[] | undefined;
  if (out === undefined) {
    out = unpack(packed);
    unpacked.set(packed, out);
  }
  return out;
}

const wrap = async <T>(pending: Promise<T>): Promise<Envelope<T>> => ({ data: await pending });

async function accountFile(accountId: number): Promise<AccountFile> {
  try {
    return await file<AccountFile>(DATA_FILES.account(accountId));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) throw new ApiError(error.path, 404, `no account ${accountId} in the index`);
    throw error;
  }
}

export const api = {
  /** Where the data ends: the last indexed block and its time. */
  meta: () => wrap(file<DataMeta>(DATA_FILES.meta)),
  metrics: (t: Timeframe) => wrap(file<ProtocolMetrics>(DATA_FILES.metrics(t))),
  /** The Exchange contract's AUSD balance, read from the chain when the data was exported. */
  tvl: () => wrap(file<TvlReading>(DATA_FILES.tvl)),
  series: (t: Timeframe) => wrap(file<readonly DailyPoint[]>(DATA_FILES.series(t))),
  /** Every UTC month since the index's first event, and where that history starts. */
  history: () => wrap(file<HistoryCurve>(DATA_FILES.history)),
  seriesByMarket: (t: Timeframe) => wrap(file<readonly MarketDailySeries[]>(DATA_FILES.seriesByMarket(t))),
  /** Open interest per market at the last indexed block: the index's open lots × the contract's last mark. */
  openInterest: () => wrap(file<OpenInterestPayload>(DATA_FILES.openInterest)),
  markets: (t: Timeframe) => wrap(file<readonly MarketBreakdown[]>(DATA_FILES.markets(t))),
  /** Every market the chain lists, with its contract parameters. Not windowed. */
  listings: () => wrap(file<readonly MarketListing[]>(DATA_FILES.listings)),
  /** Every funding rate applied in the window, per market, with their sum. */
  fundingSeries: (t: Timeframe) => wrap(file<readonly MarketFundingSeries[]>(DATA_FILES.fundingSeries(t))),
  /** The protocol treasury's AUSD in and out per day, from a chain-log scan: with the daily flows it rebuilds the exchange balance. */
  protocolTreasuryDays: () => wrap(file<ProtocolTreasuryDays>(DATA_FILES.treasury)),
  liquidations: async (t: Timeframe, limit: number, offset = 0) => {
    const all = rows(await file<Packed<LiquidationRecord>>(DATA_FILES.liquidations(t)));
    return { data: all.slice(offset, offset + limit) as readonly LiquidationRecord[] };
  },
  /** By address, any case. `not-linked` is an ordinary answer, not an error. */
  wallet: async (address: string): Promise<Envelope<WalletLookup>> => {
    const lower = address.toLowerCase();
    const match = rows(await file<WalletsFile>(DATA_FILES.wallets)).find((w) => w.address.toLowerCase() === lower);
    if (match === undefined) {
      return { data: { kind: 'not-linked', address: lower, reason: 'no Perpl account in the index is owned by this address.' } };
    }
    return { data: { kind: 'found', profile: (await accountFile(match.accountId)).profile, resolvedBy: 'index' } };
  },
  /** By address prefix, any case. No match is an ordinary empty list. */
  walletSearch: async (prefix: string): Promise<Envelope<WalletSearchPayload>> => {
    const lower = prefix.toLowerCase();
    const matches = rows(await file<WalletsFile>(DATA_FILES.wallets)).filter((w) => w.address.toLowerCase().startsWith(lower)).slice(0, SEARCH_LIMIT);
    return { data: { query: prefix, matches, limit: SEARCH_LIMIT } };
  },
  /** By account id. A missing account is an ApiError with status 404. */
  account: async (accountId: number): Promise<Envelope<WalletProfile>> => ({ data: (await accountFile(accountId)).profile }),
  accountPositions: async (accountId: number): Promise<Envelope<AssessedPositions>> => ({ data: (await accountFile(accountId)).positions }),
  /** Newest first; the archive keeps the latest `DataMeta.accountListLimit`. */
  roundTrips: async (accountId: number, limit: number, offset = 0): Promise<Envelope<readonly RoundTrip[]>> => ({
    data: rows((await accountFile(accountId)).roundTrips).slice(offset, offset + limit),
  }),
  /** Newest first; the archive keeps the latest `DataMeta.accountListLimit`. */
  accountFills: async (accountId: number, limit: number, offset = 0): Promise<Envelope<AccountFillsPage>> => {
    const a = await accountFile(accountId);
    const all: readonly AccountFill[] = rows(a.fills);
    return { data: { fills: all.slice(offset, offset + limit), limit, offset, hasMore: offset + limit < all.length || a.moreFills } };
  },
  /** The account's UTC days in the window, oldest first. */
  accountDays: async (accountId: number, t: Timeframe): Promise<Envelope<readonly TraderDayPoint[]>> => {
    const [a, meta] = await Promise.all([accountFile(accountId), file<DataMeta>(DATA_FILES.meta)]);
    return { data: daysInWindow(rows(a.days), t, meta.blockAtMs) };
  },
  /** The computed-insight facts for one account, with the cross-account leverage baseline. */
  accountInsights: async (
    accountId: number,
  ): Promise<Envelope<{ readonly facts: WalletInsightFacts; readonly baseline?: (LeverageBaseline & { readonly computedAtMs: number }) | undefined }>> => {
    const [a, baseline] = await Promise.all([accountFile(accountId), file<LeverageBaseline & { readonly computedAtMs: number }>(DATA_FILES.leverageBaseline)]);
    if (a.insights === undefined) throw new ApiError(DATA_FILES.account(accountId), 404, `no account ${accountId} in the index`);
    return { data: { facts: a.insights, baseline } };
  },
  /** One leaderboard page, sorted over the whole board, optionally filtered by an address prefix or account id. */
  traders: async (
    t: Timeframe,
    ranking: TraderRanking,
    limit: number,
    offset: number,
    q?: string,
    sort?: { readonly key: string; readonly direction: SortDirection },
  ): Promise<Envelope<TraderList>> => {
    // ROI is lifetime whatever the window: its board lives in the all-time file.
    const f = await file<TradersFile>(DATA_FILES.traders(ranking === 'roi' ? 'all' : t));
    return { data: listTraders(f, ranking, { limit, offset, query: q, sort: sort as Parameters<typeof listTraders>[2]['sort'] }) };
  },
  /** The Traders cards: counts, the median PnL and liquidations over the same day buckets. */
  traderSummary: (t: Timeframe) => wrap(file<TraderSummary>(DATA_FILES.traderSummary(t))),
  liquidationSummary: (t: Timeframe) => wrap(file<LiquidationSummary>(DATA_FILES.liquidationSummary(t))),
  /** Every open position at the last indexed block under a price shock. No timeframe: the payload carries its block. */
  risk: () => wrap(file<RiskSnapshot>(DATA_FILES.risk)),
};
