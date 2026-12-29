/** Links only a real 64 character hash, so a placeholder can never look like evidence. */
export function explorerUrl(txHash: string): string | null {
  return /^[0-9a-f]{64}$/i.test(txHash) ? `https://stellar.expert/explorer/testnet/tx/${txHash.toLowerCase()}` : null;
}
