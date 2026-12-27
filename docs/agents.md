# Connect an agent

Buyfont runs over MCP stdio. Orders, kits and saved projects live on the machine running the tool. Use a trusted interactive host for paid orders. No HTTP server, browser tab or dashboard is needed to talk to Buyfont.

## Codex and Claude Code plugins

Choose one setup per client. The [GitHub plugin](../plugins/buyfont) pairs the buy-font skill with a local MCP server. It needs Git, npm and Node.js 22.18 or later on the client’s PATH. The first start uses `npx` to fetch the pinned release from GitHub and resolve its runtime dependencies from npm. Review the [server command](../plugins/buyfont/mcp.json), [source](../src) and [privacy notes](../SECURITY.md) before installing.

### Codex CLI

Run these commands from a terminal. They add the [Git-backed marketplace](https://developers.openai.com/plugins/build/plugins) at the release tag and install Buyfont. Restart the client and check the registered tools with `codex mcp list`.

```sh
codex plugin marketplace add rileycx/buyfont --ref v0.8.0
codex plugin add buyfont@buyfont-tools
```

To remove the plugin, run `codex plugin remove buyfont@buyfont-tools`. To remove the catalog too, run `codex plugin marketplace remove buyfont-tools`.

### Claude Code

Use the [marketplace install command](https://code.claude.com/docs/en/plugins/install) from a terminal with a recent version of Claude Code.

```sh
claude plugin install buyfont --marketplace rileycx/buyfont#v0.8.0
```

In a Claude Code session, the equivalent is `/plugin install buyfont --marketplace rileycx/buyfont#v0.8.0`. Reload plugins or restart, then check `/mcp` in a project you trust. To uninstall, run `claude plugin uninstall buyfont@buyfont-tools`.

### Troubleshooting

- If the first launch times out, run `npx --yes https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.tgz --version` once to populate the package cache.
- If GitHub shorthand tries SSH on a machine without a GitHub key, substitute `https://github.com/rileycx/buyfont.git` for `rileycx/buyfont` and keep the tag selector.
- If your client doesn’t support Git plugins, use the [desktop bundle](#desktop-bundle) or [CLI configuration](#one-time-setup). For clients that understand the [portable manifest](https://agent-plugins.org/), the [plugin ZIP](https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-plugin.zip) contains the manifests and skill. The client still needs npx.
- Removing a plugin leaves your private `~/.buyfont` library in place. Keep your original purchase documents.

## Desktop bundle

Download [buyfont-0.8.0.mcpb](https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.mcpb) and open it in a client that accepts [MCP bundles](https://github.com/modelcontextprotocol/mcpb) and provides Node.js 22.18 or later. Review the publisher, [release checksums](https://github.com/rileycx/buyfont/releases/download/v0.8.0/SHA256SUMS) and requested tools. The bundle is unsigned. If your client requires a signature or has an older runtime, use the CLI setup below.

The bundle contains the server, production dependencies, license notices, an open demo font and the buy-font instructions. It includes no account, token or browser binary. Try asking for “Inter Bold” first. Browser cart preparation needs a matching Playwright Chromium installation on the same computer. To install the optional browser from a terminal, run the following with Node.js 22.18 or later.

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.tgz install-browser
```

## One-time setup

[Install the CLI](cli.md) and run `buyfont install-browser` if you want the foundry cart adapters.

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

For a repository-scoped [agent skill](https://developers.openai.com/codex/skills/), copy the directory [skills/buy-font](../skills/buy-font) to `.agents/skills/buy-font` in the project where the agent works. You can also extract the [release skill archive](https://github.com/rileycx/buyfont/releases/download/v0.8.0/buy-font-skill.zip) into `.agents/skills/`. Keep its `references` and `agents` folders. The skill works with MCP or the CLI.

## Choose an access level

- `buyfont mcp --offline` exposes only `plan_fonts` against the bundled public directory, with no network calls or access to personal projects, connected sellers or purchases. Use this mode in a research agent. Installing the package for the first time may still download dependencies.
- `buyfont mcp --catalog-only` exposes the same single tool and allows public catalog lookups. A client can request `offline: true` per call.
- `buyfont mcp` enables the full private library, project and checkout tools. For file changes, use one trusted local client root or specify `buyfont mcp --project /absolute/path/to/site`. Another option is `BUYFONT_PROJECT_ROOT` in the server’s launch environment.

For independent tools that need just the public data, [retrieve one lookup page](../registry/README.md#look-up-one-family). The [plain-text guide](https://raw.githubusercontent.com/rileycx/buyfont/main/llms.txt) works without an account or plugin.

## Try a real workflow

> Use Buyfont to get Inter in regular and bold for this site. Install them in the project, link the stylesheet and verify the fonts load.

> Identify the font in our headline styles. Check whether project studio already has the right web license. Get the final price for anything missing.

> Use Buyfont to prepare Söhne Buch for Example Studio on example.org. We expect 35,000 pageviews per month. Show me the exact licensee, term and total before paying.

If you have permission to inspect a page, use the computed family, weight and slant as clues. Confirm the exact seller and cut. A fallback, variable setting or file in a design project alone cannot establish web rights.

Try `demo_purchase` before connecting a real account. It produces a local simulated decision and a real open sample. No merchant or payment tool is called.

## Tool map

| MCP tool           | Purpose                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plan_fonts`       | Research 1–25 families at once. Returns listings, seller metrics, earlier kit IDs where in scope, and missing facts. No cart, download or quote.           |
| `project_fonts`    | Use `add` with a delivered kit, `install` from `fonts.lock` or `audit` to check the project. See [project setup](projects.md).                             |
| `save_project`     | Save new verified buyer facts only when requested. Requires a profile name and `details` with a licensee and domain. Refuses to overwrite.                 |
| `inspect_css`      | Read CSS names, styles and fallback roles. Supply a profile or owner and site to include earlier purchases. No imports are fetched.                        |
| `find_fonts`       | Return candidates, stable listing IDs where available, seller guidance and an optional search query.                                                       |
| `font_options`     | Read styles, packages and subsets without creating a seller cart.                                                                                          |
| `existing_license` | Check exact family records. Supply `profile` or both `licensee` and `domain` for private orders. Verify term, usage, style and authenticity independently. |
| `buy_font`         | Start with a name, listing ID or public product page. Return the next questions, a kit, a cart, or a buyer review.                                         |
| `review_checkout`  | Present confirmed [terms](../schemas/review-terms.json) from an external checkout for the buyer’s decision.                                                |
| `purchase_status`  | Read the latest decision or reconcile a connected order. Optional `waitSeconds` waits up to 30 seconds for a decision or pending seller delivery.          |
| `claim_approval`   | Consume the buyer’s approval for a matching external order immediately before submission.                                                                  |
| `record_order`     | File the real seller order number, license reference if available, and actual charged amount. Return a private document inbox.                             |
| `collect_order`    | Collect original files from that inbox. No file paths or document payloads are accepted from the model.                                                    |
| `demo_purchase`    | Ask the host for a simulated decision. No charge.                                                                                                          |

## Remember a project

When asked to remember a client, call `save_project` once with confirmed facts. For example, a fictional studio might supply this input.

```json
{
  "profile": "studio",
  "linkToProject": true,
  "details": { "licensee": "Example Studio", "domain": "example.org", "monthlyPageviews": 35000 }
}
```

Use `linkToProject` only when the buyer also wants this specific local folder linked. When linked, `plan_fonts`, `existing_license`, `buy_font` and `project_fonts` can use the saved profile automatically. No profile file is added to the website. To use a named profile without linking, omit `linkToProject`.

On a later request pass `{"font":"Söhne Buch","profile":"studio"}` to `buy_font`. Buyfont fills the owner, site and relevant pricing facts. A pageview count never fills a visitors field. Changing the site drops saved traffic. Changing the legal owner drops all saved facts. Use `save_project` only after the buyer asks. To replace outdated facts, have the buyer update the named profile with the [CLI](cli.md#save-license-details).

## Plan and install

For a batch, send `{"fonts":["Söhne Buch","GT America","Inter Bold"],"offline":true}` to `plan_fonts`. Supply a known `profile` in full mode, or pass numbers such as `"usage":{"monthlyPageviews":35000}` in any mode. A `webTier` is a published option to check. A `selection` comes from live product controls. Neither authorizes a payment.

In `plan_fonts`, a `check_variant` route means the publisher is known and an individual Webfonts product can be checked online. Use `font_options` for the collection and `buy_font` with the exact cut. If a name matches more than one publisher, confirm the edition and use its listing ID. Keep `reference_only` results out of checkout and file installation.

When the request includes setting up the website, use `buy_font` with `{"font":"Inter Bold","install":true}`. For a connected commercial seller, include the exact ID, confirmed styles and `prepareCart:true` when authorized to share those details. The client can then present the final quote and collect the buyer’s decision within this same call. An unchanged existing grant can skip another payment entirely.

If `project.ok` is true, link the returned stylesheet after verifying the web root. If an order is already `issued` but installation needs attention, fix the project and call `project_fonts` with `{"action":"add","kitId":"…","profile":"studio"}`. A delayed order can be checked via `purchase_status` using `waitSeconds` and the review ID. Never purchase again for an installation failure.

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
- `needs_info` returns `missing` field names and `resume`, a ready-to-use input pinned to the resolved listing. Merge the answers into `resume` and call `buy_font` again. Ask the buyer once for the unresolved items. Preserve the exact edition and style labels.
- `ready_to_prepare` allows a second call with `prepareCart: true` after the buyer has requested preparation and authorized sharing the required details. This can create a shareable cart or request a seller quote.
- `existing_license` means the earlier purchase needs review or is ready for reuse with `existingKitId`. Only set `newLicense:true` if the buyer explicitly needs different or renewed rights after checking those records. It never clears an unresolved attempt.
- `delivered` returns an open kit. Use `kit.location` and copy only `websiteFiles`. Preserve the notices and link `fonts.css`. `open_license` is a preview.
- `checkout_ready` provides a seller link and a provisional amount. `manual_review` calls for verification on the seller’s page. Neither status indicates a payment.
- `awaiting_approval` means the order is still pending. Never pay. Let the buyer use the [terminal fallback](cli.md#review-and-collect) if the client cannot relay a decision.
- `issued` means the connected seller supplied the order. `simulated` is a demo. Neither requires a separate payment. For all other review states read `review.phase` and [recovery instructions](../SECURITY.md#recover-an-order).

If a shop requires a custom quote, `manual_review` can include an unsent `inquiry` with a subject and message. Confirm the seller, legal licensee, usage figures and recipient with the buyer before sharing any details. A quote request or seller estimate cannot authorize a payment.

A `selection` on a `manual_review` plan contains live product-page lines, optionally the named tier and its limits. At DJR, Lineto, Pangram Pangram, General Type Studio or OH no, recreate these on the seller page. No cart has been created and listed prices are provisional.

For Pangram Pangram, confirm combined monthly pageviews. Check each individual price with **Web License** selected and **Print License** off for a web-only request. Recheck after every package change.

For Swiss Typefaces, supply `swissPlan`. An individual uses `personal`, a single legal entity uses `company` and `group` needs a quote. For a company, include `companyEmployees` and `sharingExtension`. A profile’s `employees` field cannot substitute for that single-entity count. A client can be the license owner while someone else pays. Verify the client’s actual rights and record the plan, tier and sharing decision in the final coverage.

## Assisted purchase

1. Verify the seller’s current checkout. Establish the exact item, named legal owner, domain, commercial terms, duration, renewal, applicable EULA revision, usage limits, masked payment label, final total, included tax and all disclosures. If the seller must collect credentials, requires a buyer decision on its page, or cannot assign the licensee, let the buyer finish there. Follow any additional host or payment-provider requirements.
2. Pass `{"terms": …}` to `review_checkout`. The [example](../examples/terms.json) shows the shape only. Use the live seller data. The buyer alone may decide. Never operate the approval UI, write its state or treat an invitation as consent.
3. Buyfont uses [MCP elicitation](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation) to ask the human for one explicit decision. Only a masked method label can appear. Keep all account numbers, tokens and login details outside the protocol. A missing or invalid reply grants nothing. For a pending review check `purchase_status`. Never retry a payment.
4. Only for an `agent` review in `approved` phase, reread the seller checkout. Send `reviewId` and the entire fresh `currentTerms` to `claim_approval`. The buyer can withdraw approval until the claim succeeds. A successful claim authorizes that agent to complete this exact checkout once before the deadline. Use the permitted checkout tool immediately. A changed order requires a new review. A prior claim discovered on resumption never authorizes another payment.
5. Report the confirmed result to `record_order` with `reviewId` and [order](../examples/order.json). Use an authorized local file tool to put the seller’s ZIP in the inbox. If it lacks clear original documents, add them separately. For individual files, put `license.pdf` or `license.txt`, `receipt.pdf` or `receipt.txt` and any original WOFF2 files in the returned inbox. Then call `collect_order`. To enable installation, include `webGrant` in the terms shown to the buyer and `faces` in the collection request, only when confirmed by the seller. See [structured delivery](sellers.md#website-installation). If file tools are unavailable, the buyer can save originals in the order inbox. Preserve other file formats privately. Never create substitute documents.

### Let the buyer choose a payment method

For an assisted order, [review terms](../schemas/review-terms.json) require exactly one of these inputs.

- `paymentLabel` for an already chosen masked method.
- `paymentChoices` for an array of one to ten distinct masked labels, such as `["Studio wallet ending 0123", "Personal wallet ending 4567"]`. The seller-confirmed amount, tax and other terms must apply to every option. Keep instruments, IDs, tokens and account numbers in the host payment tool.

The buyer selects one option to approve an exact order and masked method. Buyfont supplies no default. Decline is listed first. On approval, `purchase_status` returns `review.quote.terms.paymentLabel`. Verify the corresponding method is still available, recheck the full order and pass the selected label in [current terms](../schemas/terms.json) without `paymentChoices`. A changed label invalidates the claim. If the method affects fees, get a fresh final checkout before review.

### When the agent has a Shop connection

For a verified US MyFonts web variant, `offer.shop.createCheckout` contains **unsent** arguments for [Shop MCP](https://shop.dev/docs/checkout). It preserves the seller, variant and unit quantity, asks for human review and includes an idempotency key. It contains no buyer or payment data. Buyfont validates the shape against the live public schema in its optional catalog tests. It never calls Shop’s checkout or payment tools.

An authorized host may use the arguments for a single new checkout once the US market is confirmed. Retrieve any existing checkout instead of starting a second one. Present Shop’s own summary unchanged in the host, its warnings and disclosures in context, labeled totals, links and unmodified private continuation URL. Confirm **License Information** in MyFonts. A billing name alone cannot establish the license owner.

If the host cannot handle the merchant’s fields, show all required information, verify the owner, or complete payment, let the buyer finish on the seller’s page. Respect escalation and required sign-in. Only an eligible client with a ready checkout and the buyer’s exact approved choice can proceed. After a successful claim, submit once. Resolve uncertainty by reading the original checkout and order. Never retry payment.

The agent should finish with what was obtained, for whom, the amount actually paid, where the original files live, and any missing proof. The review state machine and recovery procedure are in [SECURITY.md](../SECURITY.md).
