# Install and audit website fonts

Buyfont generates web assets and a [versioned lockfile](../schemas/fonts-lock.json). A developer or agent links the generated stylesheet in the site's existing layout. Project commands never create a cart, present an approval, submit a payment or renew a license.

## Start from a website directory

[Install the CLI](cli.md) and use an ordinary directory outside your private library. Set `--project PATH` to work on a different directory.

```sh
buyfont add "Inter Bold"
buyfont add "Fraunces" --styles "variable italic" --subsets latin
buyfont audit
```

For a project serving `public/` at its URL root, add one stylesheet link.

```html
<link rel="stylesheet" href="/fonts/buyfont/fonts.css" />
```

For a plain `index.html` served from the project root, use `./public/fonts/buyfont/fonts.css`. The CLI returns `stylesheetFile`, `assumedWebRoot`, `stylesheet` and an HTML suggestion. It assumes a root-level static page when there is an `index.html` without a `package.json`. Verify the actual static root, asset prefix and route depth. Do not expose the entire repository just to make a URL work.

```css
h1 {
  font-family: 'Inter', system-ui, sans-serif;
  font-weight: 700;
}
```

Serve the site through its normal build. Check that the page loads the expected stylesheet and WOFF2 responses and that the heading actually uses the new font. In a browser test, require a nonempty response from `document.fonts.load('700 24px "Inter"', 'Example')` and verify the returned faces loaded. An audit checks files and records. It cannot tell which CSS rule wins in the browser.

## Connect an agent to a project

Start `buyfont mcp --project /absolute/path/to/site` or set `BUYFONT_PROJECT_ROOT` in the server's trusted launch environment. Otherwise the client must provide one local MCP root. The tool arguments never choose arbitrary write paths. Use the CLI in the target directory if the client cannot supply a root.

| Tool            | Example input                                                  |
| --------------- | -------------------------------------------------------------- |
| `buy_font`      | `{"font":"Inter Bold","install":true}`                         |
| `project_fonts` | `{"action":"add","kitId":"<delivered ID>","profile":"studio"}` |
| `project_fonts` | `{"action":"install","offline":true}`                          |
| `project_fonts` | `{"action":"audit"}`                                           |

Only request `install:true` for an authorized website change. If a seller order finishes but the project reports `attention`, fix the project and use the existing kit ID. For a pending delivery, use `purchase_status` with the review ID. Never place the order again to repair a site.

## Remember the client locally

```sh
buyfont profile studio --licensee "Example Studio" --domain example.org --pageviews 35000
buyfont project studio
buyfont project
```

The link lives in `~/.buyfont/projects.d/` under a digest of this machine’s resolved project path. The repo cannot nominate a buyer. Moving or cloning a project requires linking it again. `buyfont project --unlink` removes the association while preserving the profile, licenses and files. To switch an existing association, unlink before linking another profile. Explicitly confirm the license owner and current facts, especially when reusing a directory.

A CLI profile update **replaces the saved details**. Include the complete current set. Keep pageviews, visitors, group staff and company employee counts distinct. For MCP use `save_project` with `linkToProject: true` only after the buyer asks to remember this directory.

## Restore a checkout

Commit `fonts.lock` and the source change that uses the fonts. The lock can reveal family names, styles, subset identifiers, versions, content checksums, grant dates and caps, and an opaque proof reference. Check whether those details can be shared before publishing it. The lock omits buyer names, domain fields, private order numbers, prices, download URLs, document contents and commercial delivery filenames.

Keep `public/fonts/buyfont/` out of version control. The generated `.gitignore` also helps identify unmodified managed output. Verify your build includes these files in the allowed website deployment even when it skips ignored files. Never commit the private library or upload it as a build artifact.

```sh
buyfont install
buyfont audit
```

- **Open fonts** use pinned Fontsource packages. Install verifies the license notice and the exact SHA-256 of each WOFF2 and notice. It can use an existing kit or cache, or fetch the pinned public files from jsDelivr. `buyfont install --offline` requires all necessary bytes locally. Repeating an unchanged install avoids the network.
- **Commercial fonts** require the same private kit and original proof. Use `buyfont add --kit KIT_ID --profile studio` after delivery. A new machine needs authorized access to that original library and the matching profile. Keep this on a trusted build host. Never expose private material to untrusted contributions, forks or public CI logs. A public lockfile by itself cannot restore a commercial font.
- **Changes** are staged under `.buyfont-installing/`. Edited or unknown output stops replacement. If an installation was interrupted, inspect the transaction and preserve any previous output before clearing it. Keep manual files elsewhere. To remove a family, review and remove the corresponding entry from `fonts.lock`, update the layout and run `install` and `audit`. Changing a lock does not cancel a subscription.

## What a commercial install checks

Buyfont compares the legal owner, site, purchase record, original receipt, license, styles and seller-confirmed web file mapping. It checks the supplied `webGrant` and current usage before writing the original WOFF2 bytes under neutral names. No conversion, subsetting or changes to the font binary occur. The seller agreement must allow this deployment. If it requires special filenames, an approved CDN, a tracking snippet, extra notices or access controls, follow the seller's instructions and verify those requirements separately.

Only a connected delivery or a documented assisted order with structured rights and file mappings can qualify. A receipt by itself, manually imported proof without such an order, an open specimen or a simulation cannot authorize a commercial install.

`buyfont audit` reports a nonzero exit status on a missing or changed file, mismatched commercial proof, missing usage fact, excess usage or an invalid term. Renewal and expiry dates within 30 days produce warnings. The audit uses the figures you supply. It never queries your analytics, detects a refund or checks for later changes in the seller agreement. Confirm actual usage and rights before deployment. [Seller contract](sellers.md) · [Order recovery](../SECURITY.md#recover-an-order)
