/** Base class for every error thrown by the SDK. */
export class EgressError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "EgressError";
  }
}

/** The anchor answered with a non-2xx status. */
export class AnchorHttpError extends EgressError {
  constructor(
    readonly status: number,
    readonly url: string,
    readonly body: unknown,
  ) {
    super(`Anchor request failed with HTTP ${status}: ${url}`, "ANCHOR_HTTP_ERROR");
    this.name = "AnchorHttpError";
  }
}

/** stellar.toml is missing a field the flow needs. */
export class DiscoveryError extends EgressError {
  constructor(message: string) {
    super(message, "DISCOVERY_ERROR");
    this.name = "DiscoveryError";
  }
}

/** SEP-10 challenge failed validation. */
export class AuthError extends EgressError {
  constructor(message: string) {
    super(message, "AUTH_ERROR");
    this.name = "AuthError";
  }
}

/** Address could not be parsed or cannot be paid safely. */
export class AddressError extends EgressError {
  constructor(message: string) {
    super(message, "ADDRESS_ERROR");
    this.name = "AddressError";
  }
}

/** The anchor answered `customer_info_needed` (SEP-31 POST /transactions, HTTP 400). */
export class CustomerInfoNeededError extends AnchorHttpError {
  constructor(
    status: number,
    url: string,
    body: unknown,
    /** SEP-12 `type` the sender should use for GET /customer, when the anchor names one. */
    readonly customerType?: string,
  ) {
    super(status, url, body);
    this.name = "CustomerInfoNeededError";
  }
}

/** The anchor answered `transaction_info_needed` with the missing transaction fields. */
export class TransactionInfoNeededError extends AnchorHttpError {
  constructor(
    status: number,
    url: string,
    body: unknown,
    readonly fields: Record<string, unknown>,
  ) {
    super(status, url, body);
    this.name = "TransactionInfoNeededError";
  }
}
