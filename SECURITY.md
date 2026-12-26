# Trust, privacy and order recovery

Buyfont is designed for a single buyer on a trusted computer. Use a dedicated private library per buyer. Run the app only on the computer where you intend to review purchases.

## Who authorizes payment

The buyer decides on the local review page. For an order using a separate checkout tool, the buyer can withdraw approval up to the moment the agent claims it. After that point, check with the seller before taking any new action. The MCP server has no approval tool. With URL elicitation, opening the URL and granting purchase approval are separate actions. Reviews expire within 15 minutes, and the decision applies to the exact quoted terms.

The loopback app checks the request host and browser origin, accepts same-origin JSON actions and scopes agent review links to registered reviews. **It is not an isolation boundary against other software on your computer.** A process or agent with control of your browser, filesystem or account can act with your privileges. Keep approval outside the agent’s control. Do not expose the server via port forwarding, run it as a public web service or give payment access to an untrusted client.

When choosing between payment methods at one price, the buyer sees masked labels only. The chosen label becomes part of the approved terms. Never enter card details or account tokens. The agent must recheck the corresponding method in its authorized checkout tool. Shop checkout arguments are prepared locally. Sending them through a separate client remains subject to seller and host requirements.

For assisted orders, the agent reports what the seller displayed. Buyfont cannot independently verify a checkout outside its connected seller protocol, force an external tool to obey a decision or prevent unrelated purchases elsewhere. Check the seller, exact terms and any additional confirmation required by your provider. Use the seller’s own payment UI when in doubt.

For direct orders, only add origins you have verified independently. Keep scoped tokens in the trusted Buyfont process environment. The merchant must enforce its own payment authorization, account ownership and durable idempotency. The example seller uses test data and has no production payment safeguards.

## Data handling

- **Local storage.** The default library is `~/.buyfont`. Set `BUYFONT_HOME` to use another private location. It contains saved project profiles, `purchases.sqlite`, original documents, seller configuration and license kits. Files are stored locally without application-level encryption. Use normal OS access controls, disk encryption and private backups.
- **Figma and pasted CSS.** The [Figma development plugin](docs/figma.md) passes only selected font metadata and scan flags to its local UI. It makes no network calls. Clipboard text is visible to the destination you choose. The app reads pasted CSS locally, without fetching its imports.
- **Optional downloads.** The [Chrome picker](docs/picker.md) reads computed styles only when you click its icon. It copies or forwards a family, weight and slant at your request. It has no permanent site access. The [desktop MCP bundle](docs/agents.md#desktop-bundle) runs local code and is unsigned. Check its source and release checksum before installing it.
- **Agent plugins.** The plugin starts `npx` with a GitHub release URL. It downloads and runs published code and npm dependencies. Check the version and source before installing. The [plugin](plugins/buyfont) includes no lifecycle hooks. A plugin install or skill invocation grants no payment authority.
- **Identification.** Local CSS and font inspection do not contact sellers. Choosing a result starts a search. Folder inventory reads only from the CLI or a local JavaScript call. The web app checks explicitly selected files on loopback. A copied review request includes untrusted font names and style hints, so read it before sharing. MCP clients can keep tool inputs, outputs and chat history. Never include payment credentials, session links, private download URLs or full documents in prompts.
- **Catalogs.** The public Fontsource index and exact open package metadata and files are obtained from Fontsource and jsDelivr. Unresolved searches can send the font name to Shop. Enter only the product name or a public product URL in search. Text typed into the specimen stays in the browser.
- **Seller requests.** An anonymous browser visits a known seller for options or cart preparation. Its storefront can load normal third-party services. Cart preparation shares the relevant selection and usage tier. Dinamo can receive a client name. A connected seller receives the SKU, licensee, domain, exact styles and configured metric. Check the recipient before proceeding.
- **Cart links.** Treat shared cart and checkout links as private. The person who opens one can see its contents. Agent responses and terminal output can include these links. Keep logs and screenshots private. Use only public product and agreement URLs in records.
- **Seller ZIPs.** Import only from a seller you trust. Buyfont reads recognized files from the archive, copies the selected proof and web fonts into the private library and records original names and hashes. Keep the source ZIP, check the documents and confirm the rights yourself. Uploaded files do not go to a remote service.
- **Files.** A SHA-256 check detects changed kit files relative to the stored manifest. It does not certify seller identity, validate a legal grant or protect against modification of both files and manifest. Never publish the full commercial kit. Keep seller originals and verify imported documents yourself.

## Recover an order

Open **License library → Orders and approvals** or run `buyfont orders` and `buyfont status REVIEW_ID`. Keep the original review ID. Never retry a payment when the result is unclear.

| Phase                              | Action                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending`                          | The buyer can reopen the review with `buyfont review REVIEW_ID --open`. No approval yet.                                                    |
| `approved`                         | For an assisted order, the agent must recheck the live terms and claim the unchanged approval before its deadline.                          |
| `claimed`                          | The approval was consumed. If resuming, look for the existing seller order. Never pay from a previously consumed approval.                  |
| `processing` or `unknown`          | The seller may have charged. Status checks use a read-only seller lookup for direct orders. Contact the seller if the result stays unclear. |
| `reported`                         | A payment was reported. File the original license and receipt. The order is still missing its documents.                                    |
| `issued` or `filed`                | Download the private kit and check the original terms. Filed documents came from the buyer or agent and are unverified.                     |
| `declined`, `changed` or `expired` | Stop. Only a new review can authorize new terms.                                                                                            |
| `unpaid`                           | The buyer confirmed no charge. Any new order needs a fresh decision.                                                                        |
| `simulated`                        | No commercial rights or money changed hands.                                                                                                |

An unresolved attempt blocks overlapping reviews for the same owner, website, family and styles. If the seller confirms there is **no order, pending payment or charge**, wait for the original deadline to pass and use **Seller confirmed no charge?** in the review. Only the buyer should release this block. Do not delete the database to retry an order.

## Report a problem

Use the repository’s **Security** tab to report a sensitive issue privately when available. Otherwise open a minimal issue asking for a private contact channel. Leave out credentials, private links, order IDs, buyer details, traces and original commercial files. Reproduce ordinary bugs with the demo or a fictional project.
