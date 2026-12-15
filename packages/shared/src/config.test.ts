import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CHAIN_IDS,
  envVarNames,
  loadNetworkConfig,
} from './config.ts';
import { ConfigError } from './errors.ts';

describe('loadNetworkConfig', () => {
  it('falls back to the documented values when the env is empty', () => {
    const mainnet = loadNetworkConfig('mainnet', {});
    assert.equal(mainnet.chainId, 143);
    assert.equal(mainnet.restBaseUrl, 'https://app.perpl.xyz/api');
    assert.equal(mainnet.collateralDecimals, 6);

    const testnet = loadNetworkConfig('testnet', {});
    assert.equal(testnet.chainId, 10143);
    assert.equal(testnet.restBaseUrl, 'https://testnet.perpl.xyz/api');
    assert.notEqual(testnet.exchangeAddress, mainnet.exchangeAddress);
  });

  it('lets the env override every field', () => {
    const config = loadNetworkConfig('testnet', {
      PERPL_TESTNET_REST_URL: 'http://localhost:8080/api',
      PERPL_TESTNET_RPC_URL: 'http://localhost:8545',
      PERPL_TESTNET_EXCHANGE: '0xabc',
      PERPL_TESTNET_COLLATERAL: '0xdef',
      PERPL_TESTNET_COLLATERAL_DECIMALS: '18',
    });
    assert.equal(config.restBaseUrl, 'http://localhost:8080/api');
    assert.equal(config.rpcUrl, 'http://localhost:8545');
    assert.equal(config.exchangeAddress, '0xabc');
    assert.equal(config.collateralAddress, '0xdef');
    assert.equal(config.collateralDecimals, 18);
  });

  it('strips trailing slashes so url joins stay clean', () => {
    const config = loadNetworkConfig('mainnet', { PERPL_MAINNET_REST_URL: 'https://x.test/api///' });
    assert.equal(config.restBaseUrl, 'https://x.test/api');
  });

  it('ignores blank env values instead of producing empty urls', () => {
    const config = loadNetworkConfig('mainnet', { PERPL_MAINNET_REST_URL: '   ' });
    assert.equal(config.restBaseUrl, 'https://app.perpl.xyz/api');
  });

  it('rejects a chain id that disagrees with the network name', () => {
    assert.throws(
      () => loadNetworkConfig('testnet', { PERPL_TESTNET_CHAIN_ID: '143' }),
      (error: unknown) => {
        assert.ok(error instanceof ConfigError);
        assert.match(error.message, /is 143 but testnet is chain 10143/);
        return true;
      },
    );
  });

  it('rejects a non-integer chain id', () => {
    assert.throws(() => loadNetworkConfig('mainnet', { PERPL_MAINNET_CHAIN_ID: 'abc' }), ConfigError);
  });

  describe('strict mode', () => {
    it('names every missing var at once', () => {
      assert.throws(
        () => loadNetworkConfig('mainnet', {}, { strict: true }),
        (error: unknown) => {
          assert.ok(error instanceof ConfigError);
          for (const name of envVarNames('mainnet')) {
            assert.match(error.message, new RegExp(name));
          }
          return true;
        },
      );
    });

    it('passes once every var is present', () => {
      const env = Object.fromEntries(
        envVarNames('testnet').map((name) => [name, name.endsWith('CHAIN_ID') ? '10143' : name.endsWith('DECIMALS') ? '6' : `value-for-${name}`]),
      );
      const config = loadNetworkConfig('testnet', env, { strict: true });
      assert.equal(config.chainId, 10143);
      assert.equal(config.exchangeAddress, 'value-for-PERPL_TESTNET_EXCHANGE');
    });
  });
});
