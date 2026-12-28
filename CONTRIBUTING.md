# Contribute to Buyfont

The most useful contributions help someone identify the exact font, select the right web rights or file the actual seller documents. Small additions are welcome.

## Help without writing code

[Request a missing family or seller](https://github.com/rileycx/buyfont/issues/new?template=foundry.yml) with a public product page. If an existing listing or cart no longer matches the shop, [report the change](https://github.com/rileycx/buyfont/issues/new?template=storefront.yml). Describe what you saw using fictional buyer details. Leave out credentials, orders, private links and font files. For an uncertain charge, start with [order recovery](SECURITY.md#recover-an-order).

## Check a foundry submission

[Start with one family](docs/foundries/README.md). For a published catalog, independently confirm the official public origin from the seller’s website. Run `buyfont seller ORIGIN` against that origin. Compare the product, SKU, terms and sizing unit with the live public shop. Never run code supplied in a submission. Verify any discrepancy with the seller before changing a cart adapter. Check one fictional request with `buyfont plan "Family" --offline` and cover special rules in tests. Record the source and review date in the pull request. A submitted file, an accepted directory edit and a live seller checkout are separate milestones.

## Add public data

You can contribute a family without writing an adapter. Edit [registry/community.json](registry/community.json) in link mode or [publish a manifest on your own site](registry/README.md#publish-from-a-foundry-website). A public entry gives no permission to transact. Cite the seller’s live product page and license guidance. Use exact family names and keep different editions distinct. Leave unconfirmed metrics out. If the seller advertises tier boundaries, preserve any conflicting ranges and cite them.

```sh
npm ci
node dist/cli.js manifest examples/buyfont.json
npm run registry
npm run check
```

For a MyFonts collection, check the family heading, named publisher, Webfonts option and public collection URL. Add the publisher and handle to [myfonts.json](registry/myfonts.json). Keep publisher editions separate. `aliases` are exact names. `relatedNames` only suggest a choice. Include the source URL and date checked in the pull request.

Commit the source change and regenerated `registry/v1` files together. `npm run registry` also rebuilds the static name files. If removing the last name in a file, remove the obsolete generated JSON identified by the check. The checks rebuild the portable archive, compare generated files and test the current resolver on [100 public requests](benchmark/README.md). The saved benchmark is historical. Keep it independent of later catalog changes.

## Run locally

Use Node.js 22.18 or later and npm.

```sh
npm ci
node dist/cli.js "ABC Diatype Regular" --json
npm run check
npx playwright install chromium firefox webkit
npm run test:ui
```

`npm ci` builds the distribution. Rebuild with `npm run build` after changing source. To run one browser, use `npm run test:ui -- --project chromium`. The default test suites use fixtures, temporary libraries and simulated orders. CI has no seller credentials.

The plugin and Node package run headlessly. `npm start` runs the stdio server. The older browser experiments remain available only in a source checkout with `npm run serve -- --open`. Neither browser assets nor their local HTTP module ship in the agent release.

## Test the downloads

- `npm run plugin` regenerates the Git-backed Codex and Claude Code catalogs, copies the skill into `plugins/buyfont` and builds the portable ZIP in `artifacts/`. Run this after updating the skill or plugin metadata. Commit the generated manifests and skill copies. `npm run check` verifies that they match.
- `npm run build` creates the [Chrome extension](docs/picker.md) in `dist/extension/` and `dist/buyfont-chrome.zip`. The browser tests inspect the shipped permissions. For popup interaction only, a temporary copy can access the local fixture page because a scripted click doesn’t grant Chrome’s `activeTab` access.
- `npm run build` also creates `dist/buyfont-figma.zip`. Keep it local and read-only. Test selection logic with `npx tsx --test test/figma.test.ts`, run `npm run test:ui -- --project chromium -g "Figma popup"` and check [Figma development setup](docs/figma.md) for host testing.
- `npm run bundle:mcpb` builds an unsigned [desktop bundle](docs/agents.md#desktop-bundle) in `artifacts/`. The build checks the agent-only package, installs production dependencies in a temporary directory, unpacks the result, checks the tool list and verifies that a client without confirmation support leaves a demo pending. No seller account is involved.

## Add a listing

1. Confirm the official public product URL, seller name, exact family, subfamilies and aliases. Find the seller’s licensing guidance. Never include a private link or copied commercial font file.
2. Add the facts to [the catalog](src/catalog). Use a stable listing ID. Keep distinct editions separate. A product link alone is enough for an agent-assisted handoff.
3. Add a resolver test for the family and product URL. Test a nearby name that must stay distinct. Include the public source in the pull request.

## Add a cart integration

Read [coverage](docs/coverage.md) and [the shared browser helper](src/providers/browser.ts). Only integrate permitted storefront interactions. Use a fresh signed-out session. Do not reuse buyer cookies, submit payment, accept terms, bypass storefront controls or log private cart links.

- Use [cartProvider](src/capabilities.ts) and the adapter map in [the engine](src/engine.ts). For compatible Fontdue shops inspect the [seller settings](src/catalog/more.ts) and [storefront adapter](src/providers/fontdue.ts). License names and tier semantics belong to each seller.
- Return `needs_info` for missing facts and `ready_to_prepare` before sending project details. Read actual style and tier labels. Keep monthly pageviews, unique visitors, users, staff and domains distinct.
- Check the exact seller origin, product, selected licenses, styles or bundle, coverage, amount and returned share URL. Avoid guessing an ISO currency from a bare dollar sign. Unexpected changes must stop at manual review.
- Test threshold edges, unavailable tiers, extra default licenses, wrong editions, changed prices and missing documents. Scripted purchase tests must use fictional accounts and the [test foundry](examples/foundry.mjs).

For a seller-operated direct connection, see [the merchant contract](docs/sellers.md). After a schema change, run `npm run build && npm run schema` and commit the updated JSON. Keep the [agent skill](skills/buy-font/SKILL.md) and guides aligned with the actual tool schemas.

## Optional live checks

`npm run test:live` contacts public catalog providers and downloads open files. It checks Shop arguments against the published tool schema without opening a checkout. Set `BUYFONT_TEST_SELECTIONS=1` to include DJR, Lineto, Pangram Pangram, OH no, General Type Studio and Swiss Typefaces product pages in a signed-out browser. Foundry cart tests are skipped by default. Run a specific cart check only when authorized to create an anonymous share link on that store.

```sh
BUYFONT_TEST_CARTS=1 npx tsx --test --test-name-pattern="Commercial Type" test/live/carts.test.ts
```

The live checks never pay. Do not point them at signed-in accounts. Keep traces, generated links, authentication details, receipts and client data out of issues and commits.

## Check seller settlement

`npm run test:checkout` uses a local fictional seller and open sample font. It exercises a real stdio buyer client and agent approval flow without a payment service. The optional [processor sandbox test](docs/sellers.md#test-with-a-dedicated-sandbox) is separate. Never use live credentials or production customers in these tests.

## Submit your change

Run `npm run format` and `npm run check`. For interface changes, attach a screenshot using a fictional project and verify narrow screens, keyboard use and accessible labels. Describe the observed behavior, the tests you ran and what still requires seller confirmation. See [SECURITY.md](SECURITY.md) for private reports.
