import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileTreasury, treasuryDaysOf, type TreasuryMovement } from './treasury.ts';

const D = Date.UTC(2026, 6, 23);
const m = (atMs: number, direction: 'in' | 'out', amountCNS: bigint, block = 1): TreasuryMovement => ({ block, atMs, direction, amountCNS });
const scan = { throughBlock: 99, scannedAtMs: 5, intervalMs: 0 };

test('movements become treasury in/out per UTC day and a signed list, with the scan beside them', () => {
  const days = treasuryDaysOf([m(D + 86_400_000 + 5, 'out', 1_703_839n), m(D + 10, 'in', 130_250_000_000n), m(D + 20, 'out', 250_000_000n)], scan, 6);
  assert.equal(days.throughBlock, 99);
  assert.deepEqual(days.days, [
    { dayMs: D, inAusd: 130_250, outAusd: 250 },
    { dayMs: D + 86_400_000, inAusd: 0, outAusd: 1.703839 },
  ]);
  assert.deepEqual(days.movements, [
    { atMs: D + 10, ausd: 130_250 },
    { atMs: D + 20, ausd: -250 },
    { atMs: D + 86_400_000 + 5, ausd: -1.703839 },
  ]);
  assert.equal(days.lastEventAtMs, D + 86_400_000 + 5);
});

const base = { depositedCNS: 1_000_000_000n, withdrawnCNS: 400_000_000n, collateralDecimals: 6, checkedAtMs: 1 };

test('the rebuild counts only treasury movements up to the block it is checked at, and names the known gap', () => {
  // Rebuilt: 1,000 − 400 + 50 in (block 10) = 650; the 70 out at block 21 is past the check.
  const r = reconcileTreasury({ ...base, atBlock: 20, scannedThroughBlock: 30, contractCNS: 677_700_465n, movements: [m(D, 'in', 50_000_000n, 10), m(D, 'out', 70_000_000n, 21)] });
  assert.equal(r?.rebuiltAusd, 650);
  assert.equal(r?.gapAusd, 27.700465);
  assert.equal(r?.withinExpected, true);
});

test('a gap outside the known 27.70 ± 1 is flagged, and a scan short of the block gives no verdict at all', () => {
  const off = reconcileTreasury({ ...base, atBlock: 20, scannedThroughBlock: 30, contractCNS: 700_000_000n, movements: [] });
  assert.equal(off?.withinExpected, false);
  assert.equal(reconcileTreasury({ ...base, atBlock: 31, scannedThroughBlock: 30, contractCNS: 0n, movements: [] }), undefined);
});
