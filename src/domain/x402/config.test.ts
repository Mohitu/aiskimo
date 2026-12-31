import { describe, expect, it } from 'vitest';
import {
  X402_NETWORK_MAINNET,
  X402_NETWORK_SEPOLIA,
  X402_USDC_BASE,
  X402_USDC_BASE_SEPOLIA,
  buildWellKnownX402,
  isX402PaidPath,
  x402AmountAtomic,
  x402Asset,
  x402Enabled,
  x402Network,
  x402PayTo,
  x402PriceDollar,
  x402PriceUsd,
} from './config';
import { buildX402RoutesConfig, x402ConnectPricingHtml, x402LlmsSection } from './routes';

/** Base Sepolia testnet config used by unit tests (gateway beta settles on mainnet). */
const SEPOLIA_ENV = {
  X402_ENABLED: '1',
  X402_PAY_TO: '0x1111111111111111111111111111111111111111',
  X402_PRICE_USD: '0.01',
  X402_NETWORK: 'base-sepolia',
};

describe('x402 config (Base Sepolia testnet)', () => {
  it('stays off when X402_ENABLED is unset', () => {
    expect(x402Enabled({})).toBe(false);
    expect(x402Enabled({ X402_ENABLED: '' })).toBe(false);
    expect(isX402PaidPath('/api/trust/check-batch')).toBe(true);
    expect(buildX402RoutesConfig({})).toBeNull();
  });

  it('enables on truthy flags', () => {
    expect(x402Enabled({ X402_ENABLED: '1' })).toBe(true);
    expect(x402Enabled({ X402_ENABLED: 'true' })).toBe(true);
    expect(x402Enabled({ X402_ENABLED: 'on' })).toBe(true);
  });

  it('resolves Sepolia network and USDC asset', () => {
    expect(x402Network(SEPOLIA_ENV)).toBe(X402_NETWORK_SEPOLIA);
    expect(x402Asset(SEPOLIA_ENV)).toBe(X402_USDC_BASE_SEPOLIA);
    expect(x402PriceUsd(SEPOLIA_ENV)).toBe(0.01);
    expect(x402PriceDollar(SEPOLIA_ENV)).toBe('$0.01');
    expect(x402AmountAtomic(SEPOLIA_ENV)).toBe('10000');
    expect(x402PayTo(SEPOLIA_ENV)).toBe(SEPOLIA_ENV.X402_PAY_TO);
  });

  it('defaults production to Base mainnet USDC', () => {
    expect(x402Network({})).toBe(X402_NETWORK_MAINNET);
    expect(x402Asset({})).toBe(X402_USDC_BASE);
  });

  it('builds Sepolia well-known discovery with gateway hints', () => {
    const doc = buildWellKnownX402('https://aiskimo.com', SEPOLIA_ENV);
    expect(doc.enabled).toBe(true);
    expect(doc.enforcement).toBe('cloudflare-monetization-gateway');
    expect(doc.facilitator).toBe('coinbase-cdp');
    const resources = doc.resources as Array<{ accepts: Array<{ network: string; amount: string }> }>;
    expect(resources.length).toBe(4);
    expect(resources[0].accepts[0].network).toBe(X402_NETWORK_SEPOLIA);
    expect(resources[0].accepts[0].amount).toBe('10000');
    const rules = doc.gatewayRules as Array<{ url: string; priceUsd: number }>;
    expect(rules.some((r) => r.url.includes('check-batch'))).toBe(true);
    expect(rules.every((r) => r.priceUsd === 0.01)).toBe(true);
  });

  it('builds exact-scheme route config for gateway/SDK consumers', () => {
    const routes = buildX402RoutesConfig(SEPOLIA_ENV);
    expect(routes).not.toBeNull();
    expect(routes!['POST /api/trust/check-batch'].accepts[0].scheme).toBe('exact');
    expect(routes!['POST /api/trust/check-batch'].accepts[0].network).toBe(X402_NETWORK_SEPOLIA);
    expect(routes!['GET /api/trust/listings/:slug/evidence.json']).toBeTruthy();
    expect(routes!['GET /api/trust/dataset.json']).toBeTruthy();
    expect(routes!['POST /api/mcp/paid']).toBeTruthy();
  });

  it('documents free vs paid in llms + connect HTML', () => {
    const llms = x402LlmsSection('https://aiskimo.com', SEPOLIA_ENV).join('\n');
    expect(llms).toContain('check-batch');
    expect(llms).toContain('Monetization Gateway');
    expect(llms).toContain('evidence.json');
    const html = x402ConnectPricingHtml('https://aiskimo.com', SEPOLIA_ENV);
    expect(html).toContain('x402-pricing');
    expect(html).toContain('Free');
    expect(html).toContain('Paid $0.01');
    expect(html).toContain('/api/mcp/paid');
  });
});
