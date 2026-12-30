import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

/** Pluggable signer. Implement it for KMS or wallet backends; `keypairSigner` covers local keys. */
export interface Signer {
  publicKey(): string;
  /** Sign a transaction envelope (base64 XDR) and return the signed envelope. */
  signTransaction(xdr: string, networkPassphrase: string): Promise<string>;
}

/** Build a signer from a secret seed (S...). Throws if the seed is invalid. */
export function signerFromSecret(secret: string): Signer {
  return keypairSigner(Keypair.fromSecret(secret));
}

export function keypairSigner(keypair: Keypair): Signer {
  return {
    publicKey: () => keypair.publicKey(),
    signTransaction: async (xdr, passphrase) => {
      const tx = TransactionBuilder.fromXDR(xdr, passphrase);
      tx.sign(keypair);
      return tx.toXDR();
    },
  };
}
