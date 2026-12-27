# Connect a foundry

A connected seller can take an agent from a specific web license to a private receipt, license and WOFF2 files after a single buyer decision. The seller remains the merchant of record and controls pricing, tax, eligibility, account access, payment and fulfillment.

This is an opt-in Buyfont interface. The commercial shops listed in [coverage](coverage.md) are separate storefront integrations. No live seller account, processor, wallet or payment authority is bundled.

## Start with a static listing

Serve a [small public manifest](../examples/buyfont.json) at `/.well-known/buyfont.json`. The [registry guide](../registry/README.md) explains how to publish names, aliases, URLs, required metrics, styles and optional tier boundaries. Use `checkout: "link"` for ordinary storefronts. A buyer can inspect or follow a listing without authorizing anything. This path is a Buyfont proposal and does not require a hosted directory service.

For direct orders, set `checkout: "buyfont-v1"`, supply exact product styles and a single sizing metric if applicable, and implement the endpoints below. Use only for orders where the buyer can receive a final quote and you can validate the entire scope. Leave complex, conditional or negotiated rights with your normal sales process. Public `webTiers` are for link mode only.

## Run the no-charge example

```sh
npm ci
npm run example:seller
npm run test:checkout
```

The [example foundry](../examples/foundry.mjs) mounts a Fetch-compatible handler in memory and issues an OFL sample. The exercise submits twice with one key, checks the result by quote ID and asserts one simulated issuance. The [integration tests](../test/merchant.test.ts) also pair the actual buyer with the handler. The [full checkout test](../test/fixtures/roundtrip.ts) runs a local test seller, discovers it from a clean buyer process, drives a real MCP client through a simulated decision, verifies private proof, installs the site and restores a clone. It covers decline, changed terms, delayed delivery, lost responses and a project edit during review. Only the test fixture maps the reserved HTTPS address to loopback. It never uses a real payment method.

## Implement the seller contract

Install the release into the server application as shown in [the API guide](api.md). Import `merchantApi` from `buyfont/merchant`. It returns a `(Request) => Promise<Response>` handler. Pass the public manifest as the optional second argument, `merchantApi(backend, manifest)`. Route unauthenticated `GET /.well-known/buyfont.json` and the authenticated `/buyfont/v1/` endpoints to this handler. Preserve the exact public HTTPS origin. It rejects a product or scope inconsistent with the public SKUs. Keep all payment endpoints behind your own authorization.

| Method and path             | Input                                                                                                     | Result                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `POST /quotes`              | [SKU and exact scope](../schemas/quote-request.json)                                                      | `201` with a [quote](../schemas/quote.json) or `422` for manual review                   |
| `GET /quotes/{id}`          | Account and quote ID                                                                                      | Return the current quote for that account, including its original expiry                 |
| `POST /orders`              | [Quote ID and accepted terms](../schemas/order-request.json), plus an `Idempotency-Key` of `buyfont-{id}` | An [issued delivery](../schemas/delivery.json) or `202` with `processing` or `attention` |
| `GET /orders/by-quote/{id}` | Account and quote ID                                                                                      | Fetch an existing result, even after expiry. Never charge.                               |

All four private endpoints require an account-specific bearer token. Return `{"status":"processing"}` if settlement is pending. Return `{"status":"attention","reason":"authentication_required"}` if buyer authentication is needed. Other supported reasons are `payment_failed` and `seller_review`. Buyfont keeps the attempt unresolved until reconciled. JSON requests use `Content-Type: application/json`. The reference handler returns `401` for missing access, `400` for invalid inputs, `409` for conflicting terms, `404` for unavailable account records, and `503` for an unconfirmed operation. The buyer follows no redirects. Serve the endpoint on the configured origin.

Implement the five methods of [Merchant](../src/merchant.ts).

1. **Authenticate** the account, check its permissions, and enforce account ownership for every resource. Use revocable, scoped tokens and an approved payment method held by the seller. Do not log authorization headers.
2. **Quote** the exact product, styles, website, legal owner and requested metric. Resolve tax and all fees. Include the effective agreement, its revision, rights, restrictions, duration, renewal obligations, payment label and disclosures. Only return `ownerConfirmed: true` and `final: true` after confirming both. Return no quote if additional buyer action is required.
3. **Current** returns the live unmodified quote, or updated terms if anything changed. Bind an immutable quote ID to one account, SKU, expiry and payment instrument. The buyer compares the full response before submitting. Any difference cancels the prior decision.
4. **Status** retrieves an existing purchase by account and quote ID. It must have no purchase side effects.
5. **Issue once** rechecks the quote, expiry, rights and payment method atomically at the seller. Persist a unique reservation before contacting your processor. Enforce idempotency across workers, restarts and retries with a database constraint and the processor’s matching key. Store the resulting order, license and web assets for recovery. An in-memory map is only suitable for the demonstration.

Buyfont’s local decision records buyer intent on a trusted machine. A client can be modified. Enforce your own account-level payment authorization, any required authentication, acceptance evidence, controls against duplicate orders and regulatory requirements. Do not treat a client-provided field as proof of those checks.

## Configure the buyer

After independently verifying the seller, inspect the catalog. Only the buyer or their administrator should make the separate connection.

```sh
buyfont seller https://seller.example
buyfont connect https://seller.example --token-env BUYFONT_TOKEN_EXAMPLE
```

`connect` pins the origin, catalog and environment variable name in a new private `sellers.d/` record. It refuses to overwrite an existing seller, origin or token variable. A followed catalog never changes these settings. To retire a connection, reconcile outstanding orders, revoke its credential with the seller and remove the corresponding private configuration. Keep the original proof.

For manual configuration, copy [sellers.json](../examples/sellers.json) into the private Buyfont directory and replace the example values with seller-supplied settings. See the [configuration schema](../schemas/sellers.json). Use a verified HTTPS origin without a trailing slash. Product pages must use the same origin.

Set the named `BUYFONT_TOKEN_…` variable through the launch environment of the trusted Buyfont process. The configuration contains the variable’s name only. Do not put a token in a prompt, source file, project configuration or command history. An MCP client may need its own protected environment.

```sh
buyfont "direct:example:example-sans" --styles Bold --licensee "Example Studio" \
  --domain example.org --pageviews 20000 --prepare
```

This example points at a reserved domain. Replace it with your own test seller first. Prepare requests share only the product and the relevant scope. When the buyer confirms the exact order through a trusted host or buyer terminal, Buyfont refreshes the quote and submits the order once.

## Website installation

To support installation include a structured `webGrant` in the proposed terms and the exact `faces` array in the delivery. This example describes a confirmed perpetual grant for a quote whose only numeric scope field is `monthlyPageviews`.

```json
{
  "selfHost": true,
  "expiresAt": null,
  "renewalAt": null,
  "limits": { "monthlyPageviews": 50000 }
}
```

Specify `validFrom` when rights start later. All timestamps use UTC. State one limit for every numeric scope field and no unrelated limits. `null` means the seller explicitly confirms no cap, expiry or renewal for that field. Omit `webGrant` when any required detail is unknown. Buyfont can still store the original purchase, but automatic installation will stop. The [project guide](projects.md) describes what the lock reveals.

For example, here is one entry in `faces`. It must name an original WOFF2 attachment and the exact purchased selection. Use a two-number array for a verified variable weight range. Never substitute desktop or trial files.

```json
[{ "file": "regular.woff2", "selection": "Regular", "weight": 400, "slant": "normal" }]
```

## Optional Stripe settlement

The [Stripe adapter](../src/stripe.ts) runs on the seller’s server. Any seller can implement the same [merchant contract](../src/merchant.ts) with a different processor. The buyer CLI has no Stripe dependency and never handles card details. For a Stripe integration install `stripe` in the merchant app and inject the server SDK. The reference was tested with stripe-node 23.4.0.

- Use `openOrderBook(privateDirectory)` from `buyfont/merchant` for one host with a persistent SQLite file. The directory holds sensitive quotes and purchased files. Use restricted filesystem permissions and backups. A distributed deployment must supply its own durable `OrderBook` with equivalent unique reservations and atomic state changes.
- Call `stripePayments(stripe, { book, mode, webhookSecret, authorize, deliver })` from `buyfont/stripe`. Start with `mode: "test"`. Isolate live credentials, event destinations and data. Keep all secrets in the seller environment. [Stripe key handling](https://docs.stripe.com/keys-best-practices)
- `authorize(account, offer)` must recheck the current tax-inclusive price, eligibility, agreement, purchaser, saved card and prior [off-session consent](https://docs.stripe.com/payments/save-and-reuse). Only for an authorized single charge return `{ customer, paymentMethod, offSessionConsent: true, oneTime: true }`. Otherwise return `null`. The helper supports one-time saved card transactions in its listed currencies. Subscriptions, connected Stripe accounts and authentication challenges need separate seller handling.
- Call `prepare(account, offer)` with an immutable quote without `paymentLabel`. It binds the chosen card, supplies a masked label and creates an unconfirmed PaymentIntent. Wire `current`, `status` and `issueOnce` to the merchant contract. The [confirmation](https://docs.stripe.com/api/payment_intents/confirm) uses the reserved idempotency key. A timeout never causes a second confirmation.
- Pass raw request bytes and the `Stripe-Signature` header to `webhook`. Subscribe to `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.requires_action` and `payment_intent.canceled`. Use [signed webhooks](https://docs.stripe.com/webhooks) and reject failed verification. Return success only after durable handling. A transient failure must allow redelivery of the event. A verified event triggers a recheck of the actual amount, currency, customer, card, capture, refund and dispute state.
- `deliver(ticket, { charge, live })` issues the real license and proof after verified settlement. Reuse stable order and license IDs for the same payment. A five-minute lease blocks concurrent issuance in the SQLite implementation. A crashed worker can be reclaimed, so the seller’s own issuance step must also be idempotent. Handle later refunds, disputes, retries and revocation in the seller’s systems.

### Test with a dedicated sandbox

Use the [reference shop](../examples/stripe-sandbox.mjs) from a source checkout. Install the Stripe CLI on the test machine. Supply a dedicated [sandbox](https://docs.stripe.com/sandboxes) credential through the test process environment as `BUYFONT_STRIPE_TEST_KEY`. Keep it out of chat, commands, Git and logs. Run `npm run test:stripe` separately. This integration test creates a fictional customer, sets up a [test method](https://docs.stripe.com/testing), submits one USD 64.80 sandbox payment including USD 4.80 tax, checks real signed test events and duplicate delivery, and verifies the installed website. It removes the sandbox customer after the run. The test payment record remains in that sandbox. No live payment or commercial font is involved. Standard `npm run check` uses offline payment fixtures.

## Contracts and limits

- Money uses positive integers in the currency’s minor units, with tax included in the total. For example, USD 87.50 is `8750` and JPY 500 is `500`. Use `0` for tax only when the seller has confirmed zero.
- The buyer’s review expires at the earlier of the seller expiry and 15 minutes. All quote times use UTC ISO timestamps. A pending processor charge can outlive a quote.
- Delivery includes the identical quote, actual order ID, license ID, exact charged total, original `license.txt` or `license.pdf`, `receipt.txt` or `receipt.pdf` and original WOFF2 files. Attachments use base64 and lowercase SHA-256. Use `encodeAttachments` to encode a file map.
- Map each font file to a selected style or package with `selection`, `weight` and `slant`. A variable weight is a two-element range. Provide `unicodeRange` where necessary. Buyfont builds CSS locally. Include only assets the owner is entitled to use. Plan for at most 40 attachments, 16 MB per font and 28 MB of decoded attachments in total.
- JSON schemas describe the wire format. Runtime validation also checks relationships such as tax against total, compatible product URLs, content hashes and exact selection coverage. A passed schema alone establishes no rights.

After submission, any lost, inconsistent or incomplete response goes to reconciliation. Buyfont uses the status endpoint and never resubmits payment automatically. [Recovery instructions →](../SECURITY.md#recover-an-order)
