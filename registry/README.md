# Open font registry

This is a set of JSON files that anyone can read, mirror or use in another tool. You do not need a Buyfont account, a commerce platform or a running server. The registry identifies products and licensing questions. Only the seller can offer current terms and issue a commercial license.

## Read the public data

- [Index and SHA-256 checksums](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/index.json)
- [Foundry listings](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/catalog.json) and [schema](../schemas/catalog.json)
- [Fontsource names and license identifiers](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/open.json) and [schema](../schemas/open-catalog.json)

Replace `main` in all links with the same release tag or commit for repeatable builds. Resolve each file path relative to the index. The files contain public metadata only. They include no font binaries, carts, buyer records, payment details or price guarantees.

```sh
curl -fsSL https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/catalog.json |
  jq '.listings[] | select(.family == "Söhne")'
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

The generated v1 files and schema checks run offline. Maintainers can refresh the [Fontsource snapshot](https://fontsource.org/docs/api/introduction) explicitly with `npm run registry -- --refresh-open`. Review the diff before committing. The snapshot date belongs to that source. Existing adapters and their verified examples are listed in [coverage](../docs/coverage.md).

## Publish from a foundry website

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

Run `buyfont seller https://example.org` against a trusted origin to inspect it. Discovery does not send credentials or enable an account. For the optional `buyfont-v1` checkout, see the [seller SDK](../docs/sellers.md). This path and format are a Buyfont proposal. Other stores have no obligation to support them.

The project distributes its code and registry contributions under [MIT](../LICENSE). Names and product links identify their respective sellers. Fontsource is the source of the open index. Always obtain fonts and licenses from an authorized source.
