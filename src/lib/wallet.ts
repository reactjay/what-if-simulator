// Minimal Solana wallet connection via injected providers (Phantom, Solflare, Backpack).
// We only need the public key to read holdings — nothing is signed.
type Provider = { connect: () => Promise<{ publicKey: { toString(): string } }>; disconnect?: () => Promise<void>; publicKey?: { toString(): string } };

export function detectWallets(): { name: string; provider: Provider }[] {
  const w = window as any;
  const found: { name: string; provider: Provider }[] = [];
  const phantom = w.phantom?.solana ?? (w.solana?.isPhantom ? w.solana : undefined);
  if (phantom) found.push({ name: 'Phantom', provider: phantom });
  if (w.solflare?.isSolflare) found.push({ name: 'Solflare', provider: w.solflare });
  if (w.backpack?.solana) found.push({ name: 'Backpack', provider: w.backpack.solana });
  if (!found.length && w.solana) found.push({ name: 'Solana wallet', provider: w.solana });
  return found;
}

export async function connectWallet(p: Provider): Promise<string> {
  const r = await p.connect();
  return (r?.publicKey ?? p.publicKey)!.toString();
}
