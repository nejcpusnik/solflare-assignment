import { test, expect } from '@playwright/test';
import { WALLET_ADDRESSES, NETWORK } from './support/constants';
import { getTokens, postBalances, balancesBody } from './support/portfolioApi';

const [address] = WALLET_ADDRESSES;
const validBody = balancesBody(WALLET_ADDRESSES);

/**
 * Negative and edge cases: the API must reject bad input with a clear 4xx
 * response, never a 5xx and never a 200 with wrong data.
 */
test.describe('Tokens endpoint: validation and auth', () => {
  // A fake address must be refused.
  test('invalid wallet address is rejected with 400', async ({ request }) => {
    const response = await getTokens(request, 'not-a-valid-address', NETWORK);
    expect(response.status()).toBe(400);
    expect((await response.json()).message).toContain('Invalid public key');
    //Invalid public key provided
  });

  // A fake network name must be refused.
  test('unsupported network is rejected with 400', async ({ request }) => {
    const response = await getTokens(request, address, 'not-a-network');
    expect(response.status()).toBe(400);
    expect((await response.json()).message).toContain('network');
    //"network" must be one of [mainnet, devnet, testnet]
  });

  for (const network of ['devnet', 'testnet']) {
    // The real test networks must work.
    test(`network "${network}" is accepted`, async ({ request }) => {
      const response = await getTokens(request, address, network);
      expect(response.status()).toBe(200);
      expect(Array.isArray((await response.json()).tokens)).toBe(true); //just checks that tokens in response is a list
    });
  }

  // A random text as the access key must be refused.
  test('token that is not a uuid4 is rejected with 403', async ({ request }) => {
    const response = await getTokens(request, address, NETWORK, { Authorization: 'Bearer not-a-uuid' });
    expect(response.status()).toBe(403);
    //Invalid API key! (plain text, not JSON)
  });

  // A key that looks like a UUID but is not version 4 must be refused.
  test('uuid that is not version 4 is rejected with 403', async ({ request }) => {
    const uuidV1 = '11111111-1111-1111-1111-111111111111'; //this is actually not a uuidV1, it is simply a malformed uuid
    const response = await getTokens(request, address, NETWORK, { Authorization: `Bearer ${uuidV1}` });
    expect(response.status()).toBe(403); //forbidden
    //Invalid API key! (plain text, not JSON)
  });
});

test.describe('Balances endpoint: validation and auth', () => {
  // A request with no wallet list must be refused.
  test('missing pubkeys is rejected with 400', async ({ request }) => {
    // A property set to undefined is left out when the body is turned into JSON.
    const response = await postBalances(request, { ...validBody, pubkeys: undefined });
    expect(response.status()).toBe(400);
    expect((await response.json()).message).toContain('pubkeys');
    //"pubkeys" is required
  });

  // Addresses must start with the extra "1" from the documentation.
  test('address without the "1" prefix is rejected with 400', async ({ request }) => {
    const response = await postBalances(request, { ...validBody, pubkeys: WALLET_ADDRESSES });
    expect(response.status()).toBe(400);
    //improvement: checking the message of the response
    //{"error":"Invalid pubkey data.","status":400} (uses "error", not "message")
  });

  // A fake currency must be refused.
  test('unsupported currency is rejected with 422', async ({ request }) => {
    const response = await postBalances(request, { ...validBody, currency: 'xxx' });
    expect(response.status()).toBe(422); //Unprocessable Content
    //improvement: checking the message of the response
    //{"error":"Unsupported currency.","status":422} (uses "error", not "message")
  });

  // A fake network name must be refused.
  test('unsupported network is rejected with 400', async ({ request }) => {
    const response = await postBalances(request, { ...validBody, network: 'not-a-network' });
    expect(response.status()).toBe(400);
    //improvement: checking the message of the response
    //"network" must be one of [mainnet, devnet, testnet]
  });

  // A random text as the access key must be refused.
  test('token that is not a uuid4 is rejected with 403', async ({ request }) => {
    const response = await postBalances(request, validBody, { Authorization: 'Bearer not-a-uuid' });
    expect(response.status()).toBe(403);
    //improvement: checking the message of the response
    //Invalid API key! (plain text, not JSON)
  });
});

test.describe('Requests without an Authorization header', () => {
  // Clears the default headers from playwright.config.ts, so no Authorization header is sent.
  test.use({ extraHTTPHeaders: {} });

  // No access key at all: the request must be refused.
  test('tokens endpoint rejects the request with 403', async ({ request }) => {
    const response = await getTokens(request, address, NETWORK);
    expect(response.status()).toBe(403);
    //This is response from Cloudflare blocking the request, not the API
    //HTML page with the title "Attention Required! | Cloudflare"
  });

  // No access key at all: the request must be refused.
  test('balances endpoint rejects the request with 403', async ({ request }) => {
    const response = await postBalances(request, validBody);
    expect(response.status()).toBe(403);
    //This is response from Cloudflare blocking the request, not the API
    //HTML page with the title "Attention Required! | Cloudflare"
  });
});

//3 more things that we found out which are not in the tests:
// 1: The token works without the word "Bearer". The standard format 
//  is Authorization: Bearer <uuid>
// 2: a missing network on both endpoints still returns 200
// 3: The error formats do not match. Some errors are JSON with a
//  "message" field (400 missing pubkeys, 400 wrong network), some are
//  JSON with an "error" field (400 invalid pubkey, 422 currency), and a
//  403 for a wrong token comes back as plain text.
