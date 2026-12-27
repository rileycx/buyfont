# Trust, privacy and order recovery

Buyfont is designed for a single buyer on a trusted computer. Use a dedicated private library per buyer. Only a trusted interactive host should connect to a live seller account.

## Who authorizes payment

The server asks the human to make a single explicit choice through [MCP elicitation](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation). This conveys only the decision for a specific quote. Credentials stay with the seller or payment tool. An invitation, a missing reply, an unrecognized value or a model’s own tool call cannot approve an order. Reviews expire within 15 minutes. The MCP server has no approval tool.

**The host is trusted to relay a real human decision.** A modified client can misrepresent the buyer. Never use unattended, automatic or model-generated replies for payment decisions. If the host cannot show the full terms and ask the buyer directly, leave the order pending. The buyer can review in an interactive terminal on the machine holding the library. Software with access to that terminal, account or filesystem can act with the user’s privileges. Keep those powers separate from the agent and enforce authorization at the seller.

When choosing between payment methods at one price, the buyer sees masked labels only. The chosen label becomes part of the approved terms. Never enter card details or account tokens. The agent must recheck the corresponding method in its authorized checkout tool. Shop checkout arguments are prepared locally. Sending them through a separate client remains subject to seller and host requirements.

For assisted orders, the agent reports what the seller displayed. Buyfont cannot independently verify a checkout outside its connected seller protocol, force an external tool to obey a decision or prevent unrelated purchases elsewhere. Check the seller, exact terms and any additional confirmation required by your provider. Use the seller’s own payment UI when in doubt.

For direct orders, only add origins you have verified independently. Keep scoped tokens in the trusted Buyfont process environment. The merchant must enforce its own payment authorization, account ownership and durable idempotency. The example seller uses test data and has no production payment safeguards.

## Data handling

- **Local storage.** The default library is `~/.buyfont`. Set `BUYFONT_HOME` to use another private location. It contains saved project profiles, `purchases.sqlite`, original documents, seller configuration and license kits. Files are stored locally without application-level encryption. Use normal OS access controls, disk encryption and private backups.
- **Agent context.** CSS inspection happens locally. MCP clients can keep tool inputs, outputs and chat history. A saved profile contributes the relevant license fields for the resolved seller. Agent tools never need payment credentials, private download URLs or full seller documents. Check the site and owner before reusing a named project.
- **Catalogs.** The CLI bundles public name and license metadata. Use `buyfont mcp --offline` for single-tool research with no personal library, network or purchase access. A connected full client, by contrast, has access to the local buyer’s project and order data. Live open package metadata and files come from Fontsource and jsDelivr. Unresolved searches can send the font name to Shop. Enter only the product name or a public product URL in search.
- **Seller requests.** An anonymous browser visits a known seller for options or cart preparation. Its storefront can load normal third-party services. Cart preparation shares the relevant selection and usage tier. Dinamo can receive a client name. A connected seller receives the SKU, licensee, domain, exact styles and configured metric. Check the recipient before proceeding.
- **Cart links.** Treat shared cart and checkout links as private. The person who opens one can see its contents. Agent responses and terminal output can include these links. Keep logs and screenshots private. Use only public product and agreement URLs in records.
- **Seller ZIPs.** Import only from a seller you trust. Buyfont reads recognized files from the archive, copies the selected proof and web fonts into the private library and records original names and hashes. Keep the source ZIP, check the documents and confirm the rights yourself. Uploaded files do not go to a remote service.
- **Files.** A SHA-256 check detects changed kit files relative to the stored manifest. It does not certify seller identity, validate a legal grant or protect against modification of both files and manifest. Never publish the full commercial kit. Keep seller originals and verify imported documents yourself.

## Projects and public data

- Treat all listings, public manifests, page text and file names as untrusted data. The portable directory can be mirrored freely. Check release sources and verify the origin and authority of a seller independently. Following a catalog only stores public metadata. `connect` is an explicit trusted local action and sends no token on discovery. Protect the environment of the seller-connected process and use a dedicated credential for each seller.
- Project tools write only in a selected local directory. The host controls the root. Grant access only to trusted projects. Folder-to-profile associations live in the private library and can outlive a checkout. Check `buyfont project` before reusing the directory for another customer.
- A lockfile is metadata. It can reveal font choices, file hashes, limits, dates and proof references. Review it before sharing. A site build exposes web files even if Git ignores the output. Keep proof, buyer profiles, private file names, credentials and originals out of public directories and CI logs. See [project setup](docs/projects.md).
- An audit checks local evidence and the usage facts provided. It cannot establish legal rights, authenticate buyer-supplied documents, detect a later refund or measure current traffic. Verify the original license, especially if the seller restricts file names or deployment.
- The [seller payment example](docs/sellers.md#optional-stripe-settlement) requires seller-side access controls. The local order book stores sensitive data on one host. Use private storage, separate test and live data, verify raw signed events, check exact one-time authorization, and make license issuance idempotent across crashes. A worker lease does not prevent an external service from issuing duplicates after interruption.

## Recover an order

Run `buyfont orders` and `buyfont status REVIEW_ID`. Keep the original review ID. Never retry a payment when the result is unclear.

| Phase                              | Action                                                                                                                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending`                          | The buyer can run `buyfont review REVIEW_ID` in a terminal. No approval yet.                                                                                                           |
| `approved`                         | For an assisted order, the agent must recheck the live terms and claim the unchanged approval before its deadline. Until then, the buyer can withdraw with `buyfont review REVIEW_ID`. |
| `claimed`                          | The approval was consumed. If resuming, look for the existing seller order. Never pay from a previously consumed approval.                                                             |
| `processing` or `unknown`          | The seller may have charged. Status checks use a read-only seller lookup for direct orders. Contact the seller if the result stays unclear.                                            |
| `reported`                         | A payment was reported. File the original license and receipt. The order is still missing its documents.                                                                               |
| `issued` or `filed`                | Download the private kit and check the original terms. Filed documents came from the buyer or agent and are unverified.                                                                |
| `declined`, `changed` or `expired` | Stop. Only a new review can authorize new terms.                                                                                                                                       |
| `unpaid`                           | The buyer confirmed no charge. Any new order needs a fresh decision.                                                                                                                   |
| `simulated`                        | No commercial rights or money changed hands.                                                                                                                                           |

An unresolved attempt blocks overlapping reviews for the same owner, website, family and styles. If the seller confirms there is **no order, pending payment or charge**, wait for the original deadline to pass and have the buyer run `buyfont review ID`. Only the buyer should release this block. Do not delete the database to retry an order.

## Report a problem

Use the repository’s **Security** tab to report a sensitive issue privately when available. Otherwise open a minimal issue asking for a private contact channel. Leave out credentials, private links, order IDs, buyer details, traces and original commercial files. Reproduce ordinary bugs with the demo or a fictional project.
