// A typo in a donation address loses a stranger's money without anyone noticing, so every address is held to the
// wallet it is meant to reach and to the shape its network expects.
import { expect, it } from 'vitest';
import { COINS } from './donate';

const network = (id: string) => COINS.flatMap((c) => c.networks).find((n) => n.id === id);

it('offers Lightning under Bitcoin as a Lightning address', () => {
  // A wallet looks up a Lightning address of the form name@domain by itself.
  const btc = COINS.find((c) => c.id === 'btc')!;
  expect(btc.networks.map((n) => n.id)).toEqual(['bitcoin', 'lightning']);
  expect(network('lightning')!.address).toMatch(/^[a-z0-9._-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/);
});

it('points every network at the wallet it is supposed to reach', () => {
  expect(Object.fromEntries(COINS.flatMap((c) => c.networks).map((n) => [n.id, n.address]))).toEqual({
    bitcoin: 'bc1q078lt57t4n5zq5md3knz3ythum0w78zmjw5eda',
    lightning: 'junkerderprovinz@cake.cash',
    ethereum: '0xFF6726C5bd76C8FD6b6bE7Ea5CEd4621fde5e841',
    solana: 'GrTyhSbZVArdaZAr3TqWDrkEGahomLtNZJ41qPLm3dHd',
    xrpl: 'rwMK2nXqChT4JYWVypMypnpctDcM9jgWmG',
  });
});
