# Open font registry

This is a set of JSON files that anyone can read, mirror or use in another tool. You do not need a Buyfont account, a commerce platform or a running server. The registry identifies products and licensing questions. Only the seller can offer current terms and issue a commercial license.

## Look up one family

A single HTTPS GET retrieves a small JSON file. The URL contains just a name prefix. The buyer’s name, domain, project details and payment information stay out of this request.

```sh
curl -fsSL https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/lookup/go.json |
  jq '.entries[] | select(.name == "Gotham")'
```

Use the public family name alone. Normalize to Unicode NFKD, lowercase and retain ASCII letters and digits. Use the first two characters, one if there is only one, or `other` if none remain. The path is `registry/v1/lookup/<prefix>.json`. For example, [Söhne](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/lookup/so.json) uses `so`. [Inter](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/lookup/in.json) uses `in`.

```js
const family = 'Söhne';
const prefix =
  family
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 2) || 'other';
const base = 'https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/lookup/';
const response = await fetch(base + prefix + '.json');
if (!response.ok) throw new Error('No lookup page available. Check the public index.');
const { entries } = await response.json();
const key = (s) => s.normalize('NFC').trim().toLowerCase();
const candidates = entries.filter((item) => key(item.name) === key(family));
```

A prefix selects a file. Match the **full** `name` and examine every candidate. `match` is `family`, `alias` or `related`. A related result is only a suggestion. Confirm ambiguous editions with the buyer. A missing page or name leaves the answer unresolved. `open_catalog` points to a package that needs verification. `reference_only` provides information and cannot authorize an order or web use. Name counts include aliases and related suggestions. They exceed the number of products.

Check optional `companyMetric`, `durationChoices`, `hasDesktopTier`, `webTiers` and `notes` before deciding which questions to ask. A company metric applies only when the buyer is using the company plan. Never infer a license term or billing period from the sizing unit.

The [lookup index](v1/lookup/index.json) lists each page and its checksum. See the [page schema](../schemas/lookup.json) and [index schema](../schemas/lookup-index.json). The two original v1 catalog files below keep their existing format. The [MyFonts collection data](myfonts.json) includes publisher and collection handle. Join to the seller catalog using `myfonts:` followed by the handle. A family page has `link` capability even when a live variant can be found for a particular cut.

## Read the public data

- [Download the complete data archive](https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-registry-v1.zip) including the schemas and an [example manifest](../examples/buyfont.json). The archive contains no executable code.
- [Index schema](../schemas/registry-index.json) and [index with SHA-256 checksums](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/index.json)
- [Foundry listings](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/catalog.json) and [schema](../schemas/catalog.json)
- [Fontsource names and license identifiers](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/open.json) and [schema](../schemas/open-catalog.json)

Replace `main` in all links with the same release tag or commit for repeatable builds. Resolve each file path relative to the index. The paths in the v1 index are fixed to `catalog.json` and `open.json`. Verify their exact bytes before parsing. The digest verifies agreement with that index. Use the [release checksums](https://github.com/rileycx/buyfont/releases/download/v0.8.0/SHA256SUMS) from a trusted release, or pin the commit independently. The files contain public metadata only. They include no font binaries, carts, buyer records, payment details or price guarantees.

```sh
curl -fsSL https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/catalog.json |
  jq '.listings[] | select(.family == "Söhne")'
```

From the extracted archive, verify both files without an account, npm or Buyfont.

```sh
cd registry/v1
jq -r '.catalog, .open | [.sha256, .path] | join("  ")' index.json | shasum -a 256 -c -
(cd lookup && jq -r '.files[] | [.sha256, .path] | join("  ")' index.json | shasum -a 256 -c -)
```

For a local lookup, run `buyfont plan "Söhne Buch" "Inter Bold" --offline`. For read-only MCP, use `buyfont mcp --catalog-only`. Add `--offline` to disable all remote lookups. Both server modes expose only `plan_fonts` and exclude private records and connected accounts.

## Interpret a listing

A stable `id` refers to a listing, which can be a family, collection, subfamily or style. A parent links related products. Only `aliases` denote exact alternate names. `relatedNames` indicate possible matches that need a decision. Multiple entries can share a URL.

| Capability  | What the Buyfont adapter can do                                                 |
| ----------- | ------------------------------------------------------------------------------- |
| `link`      | Point to the seller. Verify styles, price and terms there.                      |
| `selection` | Check a requested selection against a live product page.                        |
| `cart`      | Prepare a cart or variant for supported orders. The final checkout is separate. |

`metric` gives the primary sizing question where known. Check pageviews, visitors, seller-defined views, licensed company headcount and group employees separately. `companyMetric` applies only to the company plan. A desktop tier or a term choice can also be required. If a field is absent, verify it with the seller. Open catalog matches still require verification of the exact package and notices. Counts across the two files can overlap.

## Contribute a listing without writing code

Add a seller or append a product to [community.json](community.json) using the [manifest schema](../schemas/buyfont.json). Use a stable lower-case seller ID and product SKU. Check each public HTTPS URL, the exact family name and the seller's own licensing guidance. Leave unknown metrics out. Include sources in the pull request. All submissions enter the directory as links. Only a separately reviewed implementation can add cart support.

```sh
npm ci
npm run registry
npm run check
```

Rebuild a portable ZIP with `npm run bundle:registry`. The generated v1 files and schema checks run offline. Maintainers can refresh the [Fontsource snapshot](https://fontsource.org/docs/api/introduction) explicitly with `npm run registry -- --refresh-open`. Review the diff before committing. The snapshot date belongs to that source. Existing adapters and their verified examples are listed in [coverage](https://github.com/rileycx/buyfont/blob/main/docs/coverage.md).

## Publish from a foundry website

For a short walkthrough, [review a one-family example](https://github.com/rileycx/buyfont/tree/main/docs/foundries) or [request a directory review](https://github.com/rileycx/buyfont/issues/new?template=listing-review.yml) after publishing.

A foundry can serve this [manifest](../schemas/buyfont.json) at `/.well-known/buyfont.json` on its own HTTPS domain without joining the central directory.

```json
{
  "version": 1,
  "id": "example",
  "name": "Example Type",
  "origin": "https://example.org",
  "termsUrl": "https://example.org/terms/web",
  "checkout": "link",
  "products": [
    {
      "sku": "example-sans",
      "family": "Example Sans",
      "url": "https://example.org/fonts/example-sans",
      "metric": "monthlyPageviews",
      "styles": ["Regular", "Bold"]
    }
  ]
}
```

To create your own file, run `buyfont manifest > buyfont.json` in a new directory. Edit the example and run `buyfont manifest buyfont.json` locally before publishing. Validation checks the schema, product origins, duplicate SKUs, file size and tier rules. It doesn't visit your site or send data. Serve the file directly at the printed HTTPS URL. The maximum size is 2 MB. Use a canonical origin without a trailing slash.

Inspect a trusted origin and optionally follow it. Change the example domain to the publisher’s actual address.

```sh
buyfont seller https://example.org
buyfont follow https://example.org
buyfont plan "Example Sans Regular" --offline
buyfont follow https://example.org --refresh
buyfont unfollow https://example.org
```

Following saves a local snapshot of the public listings. Updates require an explicit refresh. An origin change or seller ID collision stops the import. Removing a catalog preserves orders, files and any separate seller connection. Discovery does not send credentials or enable an account. For the optional `buyfont-v1` checkout, see the [seller SDK](https://github.com/rileycx/buyfont/blob/main/docs/sellers.md). This path and format are a Buyfont proposal. Other stores have no obligation to support them.

## Publish optional web tiers

A link-only product may replace `metric` with a `webTiers` object. This helps agents route a project to the right license page before opening a browser. The example uses two tiers for the same metric.

```json
{
  "checkedOn": "2026-12-27",
  "source": "https://example.org/terms/web",
  "options": [
    {
      "name": "Web",
      "url": "https://example.org/fonts/example-sans/web",
      "range": { "metric": "monthlyVisitors", "min": 1, "max": 25000 }
    },
    {
      "name": "Web Plus",
      "url": "https://example.org/fonts/example-sans/web-plus",
      "range": { "metric": "monthlyVisitors", "min": 25001 },
      "billing": "quote"
    }
  ]
}
```

- Each URL must point to the same seller origin. Keep source and terms links public. Use the actual date of the source check.
- Include `licenseClass` on every option if the seller makes a distinction between `personal` and `commercial`. Never assume personal eligibility.
- Use one metric per class. Both ends of a range are inclusive. Omit `max` for an open-ended range. Leave out `range` for a flat offer. When ranges overlap, leave a gap, or require a missing usage figure, the agent should seek clarification.
- Set `webModule` if web use requires an additional SKU. Use `billing: "quote"` for a custom offer or `"recurring"` when a recurring payment applies. An absent value leaves the schedule unknown. Use `note` and `termsUrl` for an important condition or agreement.
- The [Berkeley Mono listing](https://usgraphics.com/catalog) demonstrates conflicting published boundaries. The public [product guide](https://usgraphics.com/products/berkeley-mono) and the catalog disagree on a cutoff. Both 7 and 50 employees need seller confirmation. Even a unique matching tier is a lead. Verify the current agreement, actual package, owner and checkout total before acting.

The project distributes its code and registry contributions under [MIT](../LICENSE). Names and product links identify their respective sellers. Fontsource is the source of the open index. Always obtain fonts and licenses from an authorized source.
