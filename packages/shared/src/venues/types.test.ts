import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sideFromWire } from './types.ts';

describe('sideFromWire', () => {
  it('reads 1 as long and 2 as short', () => {
    assert.equal(sideFromWire(1), 'long');
    assert.equal(sideFromWire(2), 'short');
  });

  it('throws on Unspecified rather than guessing long', () => {
    // 0 is Unspecified on the wire. The contract's 0 is LONG, which is exactly
    // the confusion that makes defaulting dangerous.
    assert.throws(() => sideFromWire(0), /unrecognised position side/);
  });

  it('throws on anything else, including the string form', () => {
    assert.throws(() => sideFromWire(3), /unrecognised position side/);
    assert.throws(() => sideFromWire('long'), /unrecognised position side/);
    assert.throws(() => sideFromWire(null), /unrecognised position side/);
  });
});
