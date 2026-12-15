import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TraderRow, TraderWindow } from '../analytics/types.ts';
import { daysInWindow, type TradersFile } from './files.ts';
import { pack, unpack } from './pack.ts';
import { listTraders } from './traderList.ts';

test('a packed list reads back as the records it was made from, an undefined field absent rather than null', () => {
  const records = [
    { a: 1, b: 'x', c: undefined },
    { a: 2, b: undefined, d: { nested: true } },
  ];
  const back = unpack(JSON.parse(JSON.stringify(pack(records))));
  assert.deepEqual(back, [{ a: 1, b: 'x' }, { a: 2, d: { nested: true } }]);
  assert.equal('c' in back[0]!, false);
});

const window: TraderWindow = { timeframe: '30d', honoursTimeframe: false, label: 'the 31 UTC days', days: 31, fromMs: 0, toMs: 1 };
const row = (accountId: number, over: Partial<TraderRow>): TraderRow => ({
  accountId,
  address: `0x${accountId.toString(16).padStart(40, 'a')}`,
  netPnlAusd: 0,
  volumeAusd: 0,
  tradeCount: 1,
  roundTrips: 20,
  wins: 10,
  losses: 10,
  winRate: 0.5,
  liquidationCount: 0,
  rescuableLiquidationCount: 0,
  marginLostAusd: 0,
  maxSpareHeldAusd: undefined,
  depositedAusd: 0,
  withdrawnAusd: 0,
  netFlowAusd: 0,
  freeBalanceAusd: 0,
  openPositionCount: 0,
  lastActiveAtMs: 0,
  roiPct: undefined,
  ...over,
});

// Account 3 is under the round-trip floor, so it is on Volume but not on Top PnL.
const rows = [row(1, { netPnlAusd: 99, volumeAusd: 10 }), row(2, { netPnlAusd: 911, volumeAusd: 30, winRate: undefined }), row(3, { netPnlAusd: 5_000, volumeAusd: 20, roundTrips: 3, winRate: undefined })];
const file: TradersFile = {
  window,
  rows: pack(rows),
  boards: { pnl: { ids: [2, 1], belowFloor: 1 }, volume: { ids: [2, 3, 1], belowFloor: undefined } },
};

test('a board pages in its exported order and carries the floor it left out', () => {
  const page = listTraders(file, 'pnl', { limit: 1, offset: 1 });
  assert.deepEqual(page.rows.map((r) => r.accountId), [1]);
  assert.equal(page.total, 2);
  assert.equal(page.belowFloor, 1);
  assert.equal(page.sort, 'netPnl');
});

test('a header sorts the whole board, unknown win rates last in both directions, never admitting anyone new', () => {
  const asc = listTraders(file, 'pnl', { limit: 50, offset: 0, sort: { key: 'winRate', direction: 'asc' } });
  assert.deepEqual(asc.rows.map((r) => r.accountId), [1, 2]);
  const byVolume = listTraders(file, 'pnl', { limit: 50, offset: 0, sort: { key: 'volume', direction: 'asc' } });
  assert.deepEqual(byVolume.rows.map((r) => r.accountId), [1, 2], 'account 3 stays off Top PnL under any order');
});

test('a sort the board does not offer keeps its preset order', () => {
  const page = listTraders(file, 'pnl', { limit: 50, offset: 0, sort: { key: 'freeBalance', direction: 'asc' } });
  assert.equal(page.sort, 'netPnl');
  assert.deepEqual(page.rows.map((r) => r.accountId), [2, 1]);
});

test('a search drops the floor: an account under it is still found, by id or by any-case address prefix', () => {
  const byId = listTraders(file, 'pnl', { limit: 50, offset: 0, query: '#3' });
  assert.deepEqual(byId.rows.map((r) => r.accountId), [3]);
  assert.equal(byId.belowFloor, undefined);
  assert.equal(byId.query, '#3');
  const byPrefix = listTraders(file, 'pnl', { limit: 50, offset: 0, query: '0xAAAA' });
  assert.equal(byPrefix.total, 3);
  assert.deepEqual(byPrefix.rows.map((r) => r.accountId), [3, 2, 1], 'ordered by the board preset, net PnL descending');
});

test("an account's days in a window start at the UTC day the window starts in", () => {
  const day = 86_400_000;
  const days = [0, 1, 2, 3].map((i) => ({ dayMs: i * day }));
  // Ends at day 3, 12:00: 24h starts at day 2, 12:00, so day 2 is in.
  assert.deepEqual(daysInWindow(days, '24h', 3 * day + day / 2).map((d) => d.dayMs / day), [2, 3]);
  assert.equal(daysInWindow(days, 'all', 0).length, 4);
});
