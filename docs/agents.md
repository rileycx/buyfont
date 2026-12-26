# Connect an agent

Buyfont runs locally over MCP stdio. The buyer and the Buyfont process should be on the same trusted computer. The review link points to that computer’s loopback address. Remote clients need a local companion or browser access to that machine. Do not expose the local server to the internet.

## Codex and Claude Code plugins

Choose one setup per client. The [GitHub plugin](../plugins/buyfont) pairs the buy-font skill with a local MCP server. It needs Git, npm and Node.js 22.18 or later on the client’s PATH. The first start uses `npx` to fetch the pinned release from GitHub and resolve its runtime dependencies from npm. Review the [server command](../plugins/buyfont/mcp.json), [source](../src) and [privacy notes](../SECURITY.md) before installing.

### Codex CLI

Run these commands from a terminal. They add the [Git-backed marketplace](https://developers.openai.com/plugins/build/plugins) at the release tag and install Buyfont. Restart the client and check the registered tools with `codex mcp list`.

```sh
codex plugin marketplace add rileycx/buyfont --ref v0.5.0
codex plugin add buyfont@buyfont-tools
```

To remove the plugin, run `codex plugin remove buyfont@buyfont-tools`. To remove the catalog too, run `codex plugin marketplace remove buyfont-tools`.

### Claude Code

Use the [marketplace install command](https://code.claude.com/docs/en/plugins/install) from a terminal with a recent version of Claude Code.

```sh
claude plugin install buyfont --marketplace rileycx/buyfont#v0.5.0
```

In a Claude Code session, the equivalent is `/plugin install buyfont --marketplace rileycx/buyfont#v0.5.0`. Reload plugins or restart, then check `/mcp` in a project you trust. To uninstall, run `claude plugin uninstall buyfont@buyfont-tools`.

### Troubleshooting

- If the first launch times out, run `npx --yes https://github.com/rileycx/buyfont/releases/download/v0.5.0/buyfont-0.5.0.tgz --version` once to populate the package cache.
- If GitHub shorthand tries SSH on a machine without a GitHub key, substitute `https://github.com/rileycx/buyfont.git` for `rileycx/buyfont` and keep the tag selector.
- If your client doesn’t support Git plugins, use the [desktop bundle](#desktop-bundle) or [CLI configuration](#one-time-setup). For clients that understand the [portable manifest](https://agent-plugins.org/), the [plugin ZIP](https://github.com/rileycx/buyfont/releases/download/v0.5.0/buyfont-plugin.zip) contains the manifests and skill. The client still needs npx.
- Removing a plugin leaves your private `~/.buyfont` library in place. Keep your original purchase documents.

## Desktop bundle

Download [buyfont-0.5.0.mcpb](https://github.com/rileycx/buyfont/releases/download/v0.5.0/buyfont-0.5.0.mcpb) and open it in a client that accepts [MCP bundles](https://github.com/modelcontextprotocol/mcpb) and provides Node.js 22.18 or later. Review the publisher, [release checksums](https://github.com/rileycx/buyfont/releases/download/v0.5.0/SHA256SUMS) and requested tools. The bundle is unsigned. If your client requires a signature or has an older runtime, use the CLI setup below.

The bundle contains the server, production dependencies, license notices, local review pages and the buy-font instructions. It includes no account, token or browser binary. Try asking for “Inter Bold” first. Browser cart preparation needs a matching Playwright Chromium installation on the same computer. To install the optional browser from a terminal, run the following with Node.js 22.18 or later.

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.5.0/buyfont-0.5.0.tgz install-browser
```

## One-time setup

[Install Buyfont](../README.md#try-it) and run `buyfont install-browser` if you want the foundry cart adapters.

For Codex CLI, register the command and restart the client. See [Codex MCP setup](https://developers.openai.com/codex/mcp/).

```sh
codex mcp add buyfont -- buyfont mcp
```

For an MCP client that accepts JSON, merge the output of `buyfont config` into its server list. It uses absolute paths for clients without your shell’s PATH. Use a stable installation for long-lived configuration. Here is the portable version if the command is on your PATH.

```json
{
  "mcpServers": {
    "buyfont": {
      "command": "buyfont",
      "args": ["mcp"]
    }
  }
}
```

For a repository-scoped [agent skill](https://developers.openai.com/codex/skills/), copy the directory [skills/buy-font](../skills/buy-font) to `.agents/skills/buy-font` in the project where the agent works. You can also extract the [release skill archive](https://github.com/rileycx/buyfont/releases/download/v0.5.0/buy-font-skill.zip) into `.agents/skills/`. Keep its `references` and `agents` folders. The skill works with MCP or the CLI.

## Try a real workflow

> Use Buyfont to get Inter in regular and bold for this site. Put the open web files under public/fonts/inter and show me the CSS.

> Identify the font in our headline styles. Check whether project studio already has the right web license. Get the final price for anything missing.

> Use Buyfont to prepare Söhne Buch for Example Studio on example.org. We expect 35,000 pageviews per month. Show me the exact licensee, term and total before paying.

From a web page, select text and use [the picker](picker.md) to copy a request containing just the CSS family, weight and slant. If an agent already has permission to inspect the page, it can read these properties from the selected element. The actual typeface can differ from CSS hints. Confirm the seller and exact style before buying.

For [selected Figma text or frames](figma.md), the plugin can copy a request without canvas text or document links. Variable settings help identify the cut. Confirm the seller offers the exact version and axes.

Try `demo_purchase` before connecting a real account. It produces a local simulated decision and a real open sample. No merchant or payment tool is called.

## Tool map

| MCP tool           | Purpose                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inspect_css`      | Read CSS names, styles and fallback roles. Supply a profile or owner and site to include earlier purchases. No imports are fetched.                        |
| `find_fonts`       | Return candidates, stable listing IDs where available, seller guidance and an optional search query.                                                       |
| `font_options`     | Read styles, packages and subsets without creating a seller cart.                                                                                          |
| `existing_license` | Check exact family records. Supply `profile` or both `licensee` and `domain` for private orders. Verify term, usage, style and authenticity independently. |
| `buy_font`         | Start with a name, listing ID or public product page. Return the next questions, a kit, a cart, or a buyer review.                                         |
| `review_checkout`  | Present confirmed [terms](../schemas/terms.json) from an external checkout for the buyer’s decision.                                                       |
| `purchase_status`  | Read the latest decision or reconcile a connected order. Optional `waitSeconds` waits up to 30 seconds for a pending decision.                             |
| `claim_approval`   | Consume the buyer’s approval for a matching external order immediately before submission.                                                                  |
| `record_order`     | File the real seller order number, license reference if available, and actual charged amount. Return a private document inbox.                             |
| `collect_order`    | Collect original files from that inbox. No file paths or document payloads are accepted from the model.                                                    |
| `demo_purchase`    | Open the local test flow without charging anyone.                                                                                                          |

## Reading the result

Use just the fields needed for this seller. Never pass payment secrets, private document URLs or credentials in Buyfont tool arguments.

```json
{
  "font": "ABC Diatype Regular",
  "licensee": "Example Studio",
  "domain": "example.org",
  "employees": 8,
  "role": "self",
  "enterprise": false,
  "use": "web"
}
```

- `choose_font` asks for an exact listing. Never substitute a near match. If the directory misses, verify a public seller page with a search tool and pass the requested family and `sellerUrl` together.
- `needs_info` asks only for missing or invalid facts. Ask the buyer once for the unresolved items. Preserve the exact edition and style labels.
- `ready_to_prepare` allows a second call with `prepareCart: true` after the buyer has requested preparation and authorized sharing the required details. This can create a shareable cart or request a seller quote.
- `open_license` is a free preview plan. `delivered` includes the open kit. Share its local `websiteUrl` with the buyer while the process runs. It gives access to that kit’s saved previews and website files. The buyer can reopen them under **License library → Try saved files** later. Keep all license notices.
- `checkout_ready` provides a seller link and a provisional amount. `manual_review` calls for verification on the seller’s page. Neither status indicates a payment.
- `awaiting_approval` is a connected seller quote or simulation. Send the buyer to the private review and check `purchase_status`. The connected flow handles submission itself. Never submit the same purchase in the browser.

If a shop requires a custom quote, `manual_review` can include an unsent `inquiry` with a subject and message. Confirm the seller, legal licensee, usage figures and recipient with the buyer before sharing any details. A quote request or seller estimate cannot authorize a payment.

A `selection` on a `manual_review` plan contains live product-page lines, optionally the named tier and its limits. At DJR, Lineto or Pangram Pangram, recreate these on the seller page. No cart has been created and listed prices are provisional.

For Pangram Pangram, confirm combined monthly pageviews. Check each individual price with **Web License** selected and **Print License** off for a web-only request. Recheck after every package change.

For Swiss Typefaces, supply `swissPlan`. An individual uses `personal`, a single legal entity uses `company` and `group` needs a quote. For a company, include `companyEmployees` and `sharingExtension`. A profile’s `employees` field cannot substitute for that single-entity count. A client can be the license owner while someone else pays. Verify the client’s actual rights and record the plan, tier and sharing decision in the final coverage.

## Assisted purchase

1. Verify the seller’s current checkout. Establish the exact item, named legal owner, domain, commercial terms, duration, renewal, applicable EULA revision, usage limits, masked payment label, final total, included tax and all disclosures. If the seller must collect credentials, requires a buyer decision on its page, or cannot assign the licensee, let the buyer finish there. Follow any additional host or payment-provider requirements.
2. Pass `{"terms": …}` to `review_checkout`. The [example](../examples/terms.json) shows the shape only. Use the live seller data. The buyer alone may decide. Never operate the approval UI, write its state or treat an invitation as consent.
3. For clients with [URL elicitation](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation), the client opens the review outside the model conversation. Otherwise, share the private `reviewUrl` only with the buyer. Keep the MCP process running. Wait for `purchase_status`.
4. Only for an `agent` review in `approved` phase, reread the seller checkout. Send `reviewId` and the entire fresh `currentTerms` to `claim_approval`. The buyer can withdraw approval until the claim succeeds. A successful claim authorizes that agent to complete this exact checkout once before the deadline. Use the permitted checkout tool immediately. A changed order requires a new review. A prior claim discovered on resumption never authorizes another payment.
5. Report the confirmed result to `record_order` with `reviewId` and [order](../examples/order.json). Use an authorized local file tool to put the seller’s ZIP in the inbox. If it lacks clear original documents, add them separately. For individual files, put `license.pdf` or `license.txt`, `receipt.pdf` or `receipt.txt` and any original WOFF2 files in the returned inbox. Then call `collect_order`. If file tools are unavailable, the buyer can attach originals in the local library. Preserve other file formats privately. Never create substitute documents.

### Let the buyer choose a payment method

For an assisted order, [review terms](../schemas/review-terms.json) require exactly one of these inputs.

- `paymentLabel` for an already chosen masked method.
- `paymentChoices` for an array of one to ten distinct masked labels, such as `["Studio wallet ending 0123", "Personal wallet ending 4567"]`. The seller-confirmed amount, tax and other terms must apply to every option. Keep instruments, IDs, tokens and account numbers in the host payment tool.

The buyer selects a method and approves the exact amount on one screen. No choice is preselected. On approval, `purchase_status` returns `review.quote.terms.paymentLabel`. Verify the corresponding method is still available, recheck the full order and pass the selected label in [current terms](../schemas/terms.json) without `paymentChoices`. A changed label invalidates the claim. If the method affects fees, get a fresh final checkout before review.

### When the agent has a Shop connection

For a verified US MyFonts web variant, `offer.shop.createCheckout` contains **unsent** arguments for [Shop MCP](https://shop.dev/docs/checkout). It preserves the seller, variant and unit quantity, asks for human review and includes an idempotency key. It contains no buyer or payment data. Buyfont validates the shape against the live public schema in its optional catalog tests. It never calls Shop’s checkout or payment tools.

An authorized host may use the arguments for a single new checkout once the US market is confirmed. Retrieve any existing checkout instead of starting a second one. Present Shop’s own summary unchanged in the host, its warnings and disclosures in context, labeled totals, links and unmodified private continuation URL. Confirm **License Information** in MyFonts. A billing name alone cannot establish the license owner.

If the host cannot handle the merchant’s fields, show all required information, verify the owner, or complete payment, let the buyer finish on the seller’s page. Respect escalation and required sign-in. Only an eligible client with a ready checkout and the buyer’s exact approved choice can proceed. After a successful claim, submit once. Resolve uncertainty by reading the original checkout and order. Never retry payment.

The agent should finish with what was obtained, for whom, the amount actually paid, where the original files live, and any missing proof. The review state machine and recovery procedure are in [SECURITY.md](../SECURITY.md).
