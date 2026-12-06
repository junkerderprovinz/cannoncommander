export interface Network { id: string; name: string; address: string }
export interface Coin { id: string; name: string; networks: Network[] }

export const COINS: Coin[] = [
  { id: 'btc', name: 'Bitcoin', networks: [
    { id: 'bitcoin', name: 'Bitcoin', address: 'bc1q078lt57t4n5zq5md3knz3ythum0w78zmjw5eda' },
    { id: 'lightning', name: 'Lightning', address: 'junkerderprovinz@cake.cash' },
  ] },
  { id: 'eth', name: 'Ethereum', networks: [{ id: 'ethereum', name: 'Ethereum', address: '0xFF6726C5bd76C8FD6b6bE7Ea5CEd4621fde5e841' }] },
  { id: 'sol', name: 'Solana', networks: [{ id: 'solana', name: 'Solana', address: 'GrTyhSbZVArdaZAr3TqWDrkEGahomLtNZJ41qPLm3dHd' }] },
  { id: 'xrp', name: 'XRP', networks: [{ id: 'xrpl', name: 'XRP Ledger', address: 'rwMK2nXqChT4JYWVypMypnpctDcM9jgWmG' }] },
];
