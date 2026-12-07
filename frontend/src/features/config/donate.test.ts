// A typo in a donation address loses a stranger's money without anyone noticing, so every address is held to the
// wallet it is meant to reach and to the shape its network expects.
import { expect, it } from 'vitest';
import { CRYPTO_MARKS } from '@glimstone/core/cryptoMarks';
import { COINS, PAYPAL } from './donate';

const networks = () => COINS.flatMap((c) => c.networks);
const network = (id: string) => networks().find((n) => n.id === id);

// Written out by hand: a table derived from COINS would agree with any mistake in it.
const WALLET: Record<string, string> = {
  bitcoin: 'bc1q078lt57t4n5zq5md3knz3ythum0w78zmjw5eda',
  lightning: 'junkerderprovinz@cake.cash',
  ethereum: '0xFF6726C5bd76C8FD6b6bE7Ea5CEd4621fde5e841',
  base: '0xFF6726C5bd76C8FD6b6bE7Ea5CEd4621fde5e841',
  optimism: '0xFF6726C5bd76C8FD6b6bE7Ea5CEd4621fde5e841',
  bsc: '0xFF6726C5bd76C8FD6b6bE7Ea5CEd4621fde5e841',
  solana: 'GrTyhSbZVArdaZAr3TqWDrkEGahomLtNZJ41qPLm3dHd',
  sui: '0xa76677f71d107c9a957c2d1814b68027cbd4ad9dbf28d911a97fad5d2fc3a414',
  xrpl: 'rwMK2nXqChT4JYWVypMypnpctDcM9jgWmG',
};

it('points every network at the wallet it is supposed to reach', () => {
  for (const n of networks()) expect(n.address, n.id).toBe(WALLET[n.id]);
  expect(new Set(networks().map((n) => n.id))).toEqual(new Set(Object.keys(WALLET)));
});

it('offers Lightning under Bitcoin as a Lightning address', () => {
  // A wallet looks up a Lightning address of the form name@domain by itself.
  expect(COINS.find((c) => c.id === 'btc')!.networks.map((n) => n.id)).toEqual(['bitcoin', 'lightning']);
  expect(network('lightning')!.address).toMatch(/^[a-z0-9._-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/);
});

it('keeps every address to the shape its network expects', () => {
  expect(network('bitcoin')!.address).toMatch(/^bc1q[02-9ac-hj-np-z]{38}$/);
  for (const id of ['ethereum', 'base', 'optimism', 'bsc']) expect(network(id)!.address).toMatch(/^0x[0-9a-fA-F]{40}$/);
  expect(network('solana')!.address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  expect(network('sui')!.address).toMatch(/^0x[0-9a-f]{64}$/);
  expect(network('xrpl')!.address).toMatch(/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/);
});

it('gives every coin a mark, a tile colour and at least one network', () => {
  for (const coin of COINS) {
    expect(Object.keys(CRYPTO_MARKS), coin.id).toContain(coin.id);
    expect(coin.tile?.color, coin.id).toMatch(/^#[0-9a-f]{6}$/);
    expect(coin.networks.length, coin.id).toBeGreaterThan(0);
  }
});

it('says on the XRP Ledger that no tag is needed, and nowhere else', () => {
  expect(networks().filter((n) => n.note).map((n) => n.id)).toEqual(['xrpl']);
});

it('prices the recurring plans in euros', () => {
  expect(PAYPAL.currency).toBe('EUR');
  expect(Object.keys(PAYPAL.plans ?? {}).sort()).toEqual(['month', 'year']);
});
