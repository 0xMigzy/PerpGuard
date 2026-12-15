import assert from 'node:assert/strict';
import { test } from 'node:test';
import { METRIC_NAMES, FIELD_LABELS, SOURCE_NAMES } from './status.ts';
import { aboutFields, conventionFields, coverageFields, methodology, qualityFields, sourceRows } from './statusContent.ts';

const META = {
  chainId: 143,
  block: 120_000_000,
  blockAtMs: Date.UTC(2026, 11, 17, 23, 59, 58),
  startBlock: 54_773_010,
  eventsProcessed: 41_234_567,
  exportedAtMs: Date.UTC(2026, 11, 18, 9, 30, 0),
  accounts: 5_400,
  accountListLimit: 2_000,
};

test('WITH NOTHING FETCHED, every archive field says Not available, never a guess', () => {
  for (const field of aboutFields({})) {
    if (field.label === 'Trading ended' || field.label === 'Rebuilding the data') continue; // fixed facts
    assert.equal(field.value.kind, 'unavailable', field.label);
  }
});

test('the sections carry exactly the labels and metrics asked for, in order', () => {
  assert.deepEqual(aboutFields({}).map((f) => f.label), FIELD_LABELS.about);
  assert.deepEqual(coverageFields({}).map((f) => f.label), FIELD_LABELS['data-coverage']);
  assert.deepEqual(conventionFields({}).map((f) => f.label), FIELD_LABELS['metric-methodology']);
  assert.deepEqual(qualityFields({}).map((f) => f.label), FIELD_LABELS['data-quality']);
  assert.deepEqual(sourceRows({}).map((r) => r.name), [...SOURCE_NAMES]);
  const m = methodology();
  for (const [section, names] of Object.entries(METRIC_NAMES)) {
    assert.deepEqual(m[section as keyof typeof m].map((x) => x.name), [...names], section);
  }
});

test('THE ARCHIVE SAYS WHERE IT ENDS: the block, its UTC time, the export and the per-account limit', () => {
  const text = JSON.stringify(aboutFields({ meta: META }));
  assert.match(text, /Dec 17, 2026/);
  assert.match(text, /block 120,000,000 \(Dec 17, 2026, 23:59:58 UTC\)/);
  assert.match(text, /from the Exchange's deployment block 54,773,010/);
  assert.match(text, /Dec 18, 2026, 09:30:00 UTC/);
  assert.match(text, /latest 2,000 round trips and its latest 2,000 fills/);
  const rebuild = aboutFields({}).find((f) => f.label === 'Rebuilding the data')!;
  assert.equal(rebuild.value.kind === 'value' && rebuild.value.href, 'https://github.com/0xMigzy/PerpGuard#rebuilding-the-data');
});

test('EVERY METRIC NAMES THE CODE THAT COMPUTES IT, and none names the deleted backend', () => {
  for (const metrics of Object.values(methodology())) {
    for (const metric of metrics) {
      assert.match(metric.code ?? '', /\.(ts|tsx)\b/, `${metric.name} names no file`);
      assert.doesNotMatch(metric.code ?? '', /apps\/backend/, `${metric.name} names apps/backend`);
    }
  }
});

test('MODELLED FIGURES ARE LABELLED: the counterfactuals, the shock and the APR', () => {
  const all = Object.values(methodology()).flat();
  for (const name of ['Preventable liquidations', 'Preventable value', 'Liquidation ladder', 'Stress test', 'Funding rates']) {
    assert.ok(all.find((m) => m.name === name)?.modelled !== undefined, name);
  }
});

test('the windows are the rolling convention ending with the data, and whole-day figures say so', () => {
  const windows = conventionFields({ meta: META }).find((f) => f.label === 'Time windows')!;
  assert.match(windows.value.kind === 'value' ? windows.value.text : '', /ROLLING[\s\S]*up to the end of the data \(Dec 17, 2026, 23:59:58 UTC\)[\s\S]*the day the data ends on/);
  const currency = conventionFields({}).find((f) => f.label === 'Currency')!;
  assert.match(currency.value.kind === 'value' ? currency.value.text : '', /AUSD, a dollar stablecoin/);
});
