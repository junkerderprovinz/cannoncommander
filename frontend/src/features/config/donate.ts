// Where donations go: Buy Me a Coffee, PayPal and the crypto wallets, the same in every app of the workshop. The
// coins come first the way a donor thinks ("I have USDT"), each chain with its own address underneath, so no chain can
// be picked without a wallet that lives on it. Tron is absent because there is no Tron address, and the EVM one would
// be lost there.
import type { CryptoCoin, PaypalConfig } from '@glimstone/core';
import { c } from '@/features/config/shared';

// The one Buy Me a Coffee page that allows framing; the profile page answers X-Frame-Options: SAMEORIGIN.
export const COFFEE_WIDGET = 'https://buymeacoffee.com/widget/page/junkerderprovinz?description=&color=%23FFDD00';

// The live PayPal app. Each plan is priced at 1 EUR a unit, and the amount is the quantity.
export const PAYPAL: PaypalConfig = {
  clientId: 'BAAbFqgNYfuCIBT_gwVE64oqj-E-jmxFiLaoR1yMIF9KK-CW16x5Pt2bSjBloqbTF4TvjFYw3ZTLnRP8_U',
  plans: { month: 'P-2ND5083133959702RNK2375A', year: 'P-2FN843952N550243RNK2375A' },
  currency: 'EUR',
};
export const PAYPAL_AMOUNTS = ['10', '25', '50'];
// PayPal's own donation page, for a desktop window whose webview opens no popups for PayPal's login.
export const PAYPAL_PAGE = 'https://www.paypal.com/donate/?hosted_button_id=76FVV52TKXTUS';

const BTC = 'bc1q078lt57t4n5zq5md3knz3ythum0w78zmjw5eda';
// One address for every EVM chain: the same key controls it on all of them.
const EVM = '0xFF6726C5bd76C8FD6b6bE7Ea5CEd4621fde5e841';
const SOL = 'GrTyhSbZVArdaZAr3TqWDrkEGahomLtNZJ41qPLm3dHd';
const SUI = '0xa76677f71d107c9a957c2d1814b68027cbd4ad9dbf28d911a97fad5d2fc3a414';
const XRP = 'rwMK2nXqChT4JYWVypMypnpctDcM9jgWmG';
// A Lightning address, which the donor's wallet resolves itself.
const LN = 'junkerderprovinz@cake.cash';

const ETHEREUM = { id: 'ethereum', name: 'Ethereum', address: EVM };
const BASE = { id: 'base', name: 'Base', address: EVM };
const OPTIMISM = { id: 'optimism', name: 'Optimism', address: EVM };
const BSC = { id: 'bsc', name: 'BNB Smart Chain', address: EVM };
const SOLANA = { id: 'solana', name: 'Solana', address: SOL };

// A network's note is the key of its text, which coins() puts in the reader's language.
export const COINS: CryptoCoin[] = [
  { id: 'btc', symbol: 'BTC', name: 'Bitcoin', tile: { color: '#f7931a', ink: '#ffffff' }, networks: [{ id: 'bitcoin', name: 'Bitcoin', address: BTC }, { id: 'lightning', name: 'Lightning', address: LN }] },
  // Native ETH only. ETH on BNB Smart Chain is a bridged token, and offering it beside the real thing invites sending
  // the wrong one.
  { id: 'eth', symbol: 'ETH', name: 'Ethereum', tile: { color: '#627eea', ink: '#ffffff' }, networks: [ETHEREUM, BASE, OPTIMISM] },
  { id: 'usdt', symbol: 'USDT', name: 'Tether', tile: { color: '#26a17b', ink: '#ffffff' }, networks: [ETHEREUM, BSC, SOLANA] },
  { id: 'usdc', symbol: 'USDC', name: 'USD Coin', tile: { color: '#2775ca', ink: '#ffffff' }, networks: [ETHEREUM, BASE, SOLANA] },
  { id: 'bnb', symbol: 'BNB', name: 'BNB', tile: { color: '#f0b90b', ink: '#161616' }, networks: [BSC] },
  { id: 'sol', symbol: 'SOL', name: 'Solana', tile: { color: '#9945ff', ink: '#ffffff' }, networks: [SOLANA] },
  { id: 'sui', symbol: 'SUI', name: 'Sui', tile: { color: '#4da2ff', ink: '#ffffff' }, networks: [{ id: 'sui', name: 'Sui', address: SUI }] },
  // Exchanges often ask for a destination tag, so the ledger says none is needed. The account is self-custody with
  // RequireDest off.
  { id: 'xrp', symbol: 'XRP', name: 'XRP', tile: { color: '#23292f', ink: '#ffffff' }, networks: [{ id: 'xrpl', name: 'XRP Ledger', address: XRP, note: 'info.xrpNote' }] },
];

export const coins = (): CryptoCoin[] => COINS.map((coin) => ({ ...coin, networks: coin.networks.map((n) => (n.note ? { ...n, note: c(n.note) } : n)) }));
