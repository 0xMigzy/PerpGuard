/**
 * One page of a leaderboard, from the exported boards: the same answer the
 * live `/traders` route gave, built in the browser.
 *
 * WHO IS ON A BOARD was decided in SQL at export time (`TradersFile.boards`);
 * this only orders and pages. A header sorts the WHOLE board, never the page
 * in hand, with the reader's rule: the key in the chosen direction, unknowns
 * last either way, then the account id ascending. A search drops the
 * round-trip floor, so it is answered from every trader of the window.
 */
import {
  MIN_ROUND_TRIPS_FOR_RATIOS,
  TRADER_RANKING_ORDER,
  parseTraderQuery,
  type SortDirection,
  type TraderList,
  type TraderRanking,
  type TraderRow,
  type TraderSortKey,
} from '../analytics/types.ts';
import { unpack } from './pack.ts';
import type { TradersFile } from './files.ts';

const SORT_VALUE: Readonly<Record<TraderSortKey, (row: TraderRow) => number | undefined>> = {
  account: (r) => r.accountId,
  netPnl: (r) => r.netPnlAusd,
  volume: (r) => r.volumeAusd,
  roundTrips: (r) => r.roundTrips,
  winRate: (r) => r.winRate,
  liquidations: (r) => r.liquidationCount,
  freeBalance: (r) => r.freeBalanceAusd,
  lastActive: (r) => r.lastActiveAtMs,
  spareHeld: (r) => r.maxSpareHeldAusd,
  deposits: (r) => r.depositedAusd,
  withdrawals: (r) => r.withdrawnAusd,
  netFlow: (r) => r.netFlowAusd,
  netFlowAbs: (r) => Math.abs(r.netFlowAusd),
  roi: (r) => r.roiPct,
};

export function compareTraders(key: TraderSortKey, direction: SortDirection): (a: TraderRow, b: TraderRow) => number {
  const value = SORT_VALUE[key];
  const sign = direction === 'asc' ? 1 : -1;
  return (a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === undefined || y === undefined) {
      if (x !== y) return x === undefined ? 1 : -1;
    } else if (x !== y) {
      return (x - y) * sign;
    }
    return a.accountId - b.accountId;
  };
}

export interface TraderListOptions {
  readonly limit: number;
  readonly offset: number;
  readonly query?: string | undefined;
  readonly sort?: { readonly key: TraderSortKey; readonly direction: SortDirection } | undefined;
}

/** Rows are unpacked once per file; a file is read once per window. */
const rowsCache = new WeakMap<TradersFile, ReadonlyMap<number, TraderRow>>();

function rowsOf(file: TradersFile): ReadonlyMap<number, TraderRow> {
  let rows = rowsCache.get(file);
  if (rows === undefined) {
    rows = new Map(unpack(file.rows).map((r) => [r.accountId, r]));
    rowsCache.set(file, rows);
  }
  return rows;
}

/** `file` must be the window's own file, or `all/traders.json` for ROI, which is lifetime. */
export function listTraders(file: TradersFile, ranking: TraderRanking, options: TraderListOptions): TraderList {
  const order = TRADER_RANKING_ORDER[ranking];
  const board = file.boards[ranking];
  if (board === undefined) throw new Error(`the ${ranking} board is not in this file`);
  const rows = rowsOf(file);
  const search = parseTraderQuery(options.query);
  const chosen = order.sortable !== undefined && options.sort !== undefined && order.sortable.includes(options.sort.key);
  const sort = chosen ? options.sort!.key : order.sort;
  const direction = chosen ? options.sort!.direction : order.direction;

  // A search drops the floor: everyone who traded in the window is findable.
  const pool = search !== undefined && order.floor ? (file.boards.volume?.ids ?? board.ids) : board.ids;
  const found = pool
    .map((id) => rows.get(id))
    .filter((r): r is TraderRow => r !== undefined)
    .filter((r) => (search === undefined ? true : search.kind === 'account' ? r.accountId === search.accountId : r.address.startsWith(search.prefix)));
  // The exported order IS the preset order; anything else is sorted here.
  const ordered = !chosen && search === undefined ? found : found.sort(compareTraders(sort, direction));
  const limit = Math.max(1, options.limit);
  const offset = Math.max(0, options.offset);
  return {
    rows: ordered.slice(offset, offset + limit),
    total: ordered.length,
    window: file.window,
    sort,
    direction,
    limit,
    offset,
    minRoundTripsForRatios: MIN_ROUND_TRIPS_FOR_RATIOS,
    ranking,
    belowFloor: order.floor && search === undefined ? board.belowFloor : undefined,
    query: search === undefined ? undefined : search.kind === 'address' ? search.prefix : `#${search.accountId}`,
  };
}
