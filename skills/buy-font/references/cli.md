# Terminal workflow

Use the installed `buyfont` command, or `node dist/cli.js` in a built Buyfont checkout. If installing the tool is authorized, the [release](https://github.com/rileycx/buyfont/releases/tag/v0.6.0) also works via `npx --yes https://github.com/rileycx/buyfont/releases/download/v0.6.0/buyfont-0.6.0.tgz` followed by the same arguments. Commands below use example values. Substitute only verified facts.

```sh
buyfont inspect ./styles.css --json
buyfont inventory ./src ./public/fonts --profile studio --json
buyfont inquiry "Suisse Intl Regular" --profile studio --json
buyfont "Suisse Intl Regular" --swiss-plan company --company-employees 33 --no-sharing --profile studio --json
buyfont "PP Neue Montreal Bold" --pageviews 22500 --profile studio --json
buyfont search "ABC Diatype" --json
buyfont styles "ABC Diatype" --json
buyfont check "ABC Diatype" --profile studio
buyfont "ABC Diatype" --styles Regular --profile studio --prepare --json
buyfont "Inter" --styles variable --subsets latin,latin-ext --json
```

Filter local records by family, licensee and domain. Keep unrelated client records private. If a profile is unavailable, use the requested `--licensee`, `--domain`, `--role self|client` and seller-specific `--pageviews`, `--visitors` or `--employees`. For Dinamo, confirm `--standard` or `--enterprise` separately.

For an assisted order, copy the fields of [the terms example](https://github.com/rileycx/buyfont/blob/v0.6.0/examples/terms.json) into a private file with the seller’s actual data. Never use example facts for a real order. The JSON command creates a pending decision and exits. Give the ID to the buyer. Only the buyer may run `buyfont review ID` interactively. Never run it for them or supply any response. Read `status` before claiming.

```sh
buyfont review proposed.json --json
buyfont status REVIEW_ID
buyfont claim REVIEW_ID current.json
```

Following a successful single-use claim, use the permitted host checkout tool once. Record the seller-confirmed result as JSON with `orderId`, optional `licenseId` and `total` containing integer `amount` in minor units and `currency`. Put the seller ZIP or individual `license.pdf` and `receipt.pdf` files in the returned inbox, then collect. Text documents and WOFF2 files also work. If a ZIP has conflicting or missing documents, add the verified originals separately.

```sh
buyfont record REVIEW_ID order.json
buyfont collect REVIEW_ID
```

For a connected seller or demo, use only `status` after the review. The connected flow handles submission on confirmation. Never run `claim` on a connected order.
