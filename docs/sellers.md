# Connect a foundry

A connected seller can take an agent from a specific web license to a private receipt, license and WOFF2 files after a single buyer decision. The seller remains the merchant of record and controls pricing, tax, eligibility, account access, payment and fulfillment.

This is an opt-in Buyfont interface. The commercial shops listed in [coverage](coverage.md) are separate storefront integrations. No live seller account, processor, wallet or payment authority is bundled.

## Run the no-charge example

```sh
npm ci
npm run example:seller
```

The [example foundry](../examples/foundry.mjs) mounts a Fetch-compatible handler in memory and issues an OFL sample. The exercise submits twice with one key, checks the result by quote ID and asserts one simulated issuance. The [integration tests](../test/merchant.test.ts) also pair the actual buyer with the handler, change terms and recover after a lost response.

## Implement the seller contract

Install the release into the server application as shown in [the API guide](api.md). Import `merchantApi` from `buyfont/merchant`. It returns a `(Request) => Promise<Response>` handler. Mount it at `/buyfont/v1/` behind your existing HTTPS account controls.

| Method and path             | Input                                                                                                     | Result                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `POST /quotes`              | [SKU and exact scope](../schemas/quote-request.json)                                                      | `201` with a [quote](../schemas/quote.json) or `422` for manual review                 |
| `GET /quotes/{id}`          | Account and quote ID                                                                                      | Return the current quote for that account, including its original expiry               |
| `POST /orders`              | [Quote ID and accepted terms](../schemas/order-request.json), plus an `Idempotency-Key` of `buyfont-{id}` | An [issued delivery](../schemas/delivery.json) or `202` with `{"status":"processing"}` |
| `GET /orders/by-quote/{id}` | Account and quote ID                                                                                      | Fetch an existing result, even after expiry. Never charge.                             |

All requests carry an account-specific bearer token. JSON requests use `Content-Type: application/json`. The reference handler returns `401` for missing access, `400` for invalid inputs, `409` for conflicting terms, `404` for unavailable account records, and `503` for an unconfirmed operation. The buyer follows no redirects. Serve the endpoint on the configured origin.

Implement the five methods of [Merchant](../src/merchant.ts).

1. **Authenticate** the account, check its permissions, and enforce account ownership for every resource. Use revocable, scoped tokens and an approved payment method held by the seller. Do not log authorization headers.
2. **Quote** the exact product, styles, website, legal owner and requested metric. Resolve tax and all fees. Include the effective agreement, its revision, rights, restrictions, duration, renewal obligations, payment label and disclosures. Only return `ownerConfirmed: true` and `final: true` after confirming both. Return no quote if additional buyer action is required.
3. **Current** returns the live unmodified quote, or updated terms if anything changed. Bind an immutable quote ID to one account, SKU, expiry and payment instrument. The buyer compares the full response before submitting. Any difference cancels the prior decision.
4. **Status** retrieves an existing purchase by account and quote ID. It must have no purchase side effects.
5. **Issue once** rechecks the quote, expiry, rights and payment method atomically at the seller. Persist a unique reservation before contacting your processor. Enforce idempotency across workers, restarts and retries with a database constraint and the processor’s matching key. Store the resulting order, license and web assets for recovery. An in-memory map is only suitable for the demonstration.

Buyfont’s local decision records buyer intent on a trusted machine. A client can be modified. Enforce your own account-level payment authorization, any required authentication, acceptance evidence, controls against duplicate orders and regulatory requirements. Do not treat a client-provided field as proof of those checks.

## Configure the buyer

Copy [sellers.json](../examples/sellers.json) into the private Buyfont directory and replace the example values with seller-supplied settings. See the [configuration schema](../schemas/sellers.json). Use a verified HTTPS origin without a trailing slash. Product pages must use the same origin.

Set the named `BUYFONT_TOKEN_…` variable through the launch environment of the trusted Buyfont process. The configuration contains the variable’s name only. Do not put a token in a prompt, source file, project configuration or command history. An MCP client may need its own protected environment.

```sh
buyfont "direct:example:example-sans" --styles Bold --licensee "Example Studio" \
  --domain example.org --pageviews 20000 --prepare
```

This example points at a reserved domain. Replace it with your own test seller first. Prepare requests share only the product and the relevant scope. When the buyer confirms the exact order through a trusted host or buyer terminal, Buyfont refreshes the quote and submits the order once.

## Contracts and limits

- Money uses positive integers in the currency’s minor units, with tax included in the total. For example, USD 87.50 is `8750` and JPY 500 is `500`. Use `0` for tax only when the seller has confirmed zero.
- The buyer’s review expires at the earlier of the seller expiry and 15 minutes. All quote times use UTC ISO timestamps. A pending processor charge can outlive a quote.
- Delivery includes the identical quote, actual order ID, license ID, exact charged total, original `license.txt` or `license.pdf`, `receipt.txt` or `receipt.pdf` and original WOFF2 files. Attachments use base64 and lowercase SHA-256. Use `encodeAttachments` to encode a file map.
- Map each font file to a selected style or package with `selection`, `weight` and `slant`. A variable weight is a two-element range. Provide `unicodeRange` where necessary. Buyfont builds CSS locally. Include only assets the owner is entitled to use. Plan for at most 40 attachments, 16 MB per font and 28 MB of decoded attachments in total.
- JSON schemas describe the wire format. Runtime validation also checks relationships such as tax against total, compatible product URLs, content hashes and exact selection coverage. A passed schema alone establishes no rights.

After submission, any lost, inconsistent or incomplete response goes to reconciliation. Buyfont uses the status endpoint and never resubmits payment automatically. [Recovery instructions →](../SECURITY.md#recover-an-order)
