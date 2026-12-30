import { StrKey } from "@stellar/stellar-sdk";
import { AddressError } from "./errors.js";

export interface ParsedDestination {
  kind: "account" | "contract" | "muxed-account" | "muxed-contract";
  address: string;
}

/**
 * Validate a `stellar_account_id` returned by an anchor with the SDK strkey parser.
 * `W...` muxed contract addresses (CAP-0084, Protocol 30) are recognised by prefix and
 * rejected clearly, because this SDK pays with classic payments and cannot carry the mux id.
 */
export function parseDestination(address: string): ParsedDestination {
  if (address.startsWith("W")) {
    throw new AddressError(
      "Muxed contract (W...) destinations are not supported yet; refusing to pay without the mux id",
    );
  }
  if (StrKey.isValidEd25519PublicKey(address)) return { kind: "account", address };
  if (StrKey.isValidMed25519PublicKey(address)) return { kind: "muxed-account", address };
  if (StrKey.isValidContract(address)) return { kind: "contract", address };
  throw new AddressError(`Invalid Stellar destination address: ${address}`);
}
