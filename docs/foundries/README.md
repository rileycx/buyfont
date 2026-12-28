# Let agents find the right license for your fonts

A designer asks an agent to buy one weight for a client’s website. You decide which product page the agent should open and which question it should ask first. Your store still handles the sale.

**Try one family.** Choose a public product URL, your license guidance and the unit you use to size a web license. Check the example below. If an existing listing needs a correction, [send the public details](https://github.com/rileycx/buyfont/issues/new?template=foundry.yml). No code or website change is needed for that.

## What changes if everyone joins?

Imagine a [designer comparing three families](../designers.md#what-if-we-switch-families) for the same site. One shop counts pageviews, another counts unique visitors and a third asks about staff. With a common file, agents could reuse confirmed details and ask only for the missing ones. More buyers could arrive at your shop ready to choose a license. Your team could spend less time on routine questions and more on custom work.

Any tool can read this format from your domain. Each foundry controls its own terms, price, sale and customer relationship. A public file can help buyers find you independently of the directory. It gives agents no payment access.

## Check a buyer’s request

These are independent examples prepared by Buyfont. They use fictional buyers and public licensing information. Inclusion does not mean a foundry has joined or endorsed Buyfont.

| Example                               | What the agent needs to get right                             |
| ------------------------------------- | ------------------------------------------------------------- |
| [ABC Diatype](dinamo/README.md)       | Whose company size counts when a studio buys for a client?    |
| [MD Nichrome](mass-driver/README.md)  | What happens when an eight-person business needs a web font?  |
| [Söhne](klim/README.md)               | How do three months of traffic translate to a page-view tier? |
| [PP Neue Montreal](pangram/README.md) | Do two sites and two weights fit the requested web license?   |

## Publish from your own site

Download the [one-family template](../../examples/buyfont.json). Replace the example names and URLs. Keep `checkout` set to `link`. A small catalog can be as simple as this.

```json
{
  "version": 1,
  "id": "example",
  "name": "Example Type",
  "origin": "https://example.org",
  "termsUrl": "https://example.org/licenses",
  "checkout": "link",
  "products": [
    {
      "sku": "example-sans",
      "family": "Example Sans",
      "url": "https://example.org/fonts/example-sans",
      "metric": "monthlyPageviews"
    }
  ]
}
```

Choose a stable ID for your foundry and a unique SKU per product. Keep each product on the declared origin. Use `monthlyPageviews`, `monthlyVisitors`, `monthlyViews`, `employees` or `companyEmployees` only when it matches your rules. Leave the field out for an uncertain or bespoke license. Describe exceptions in your linked terms. Leave `styles` out unless you can maintain the list.

Serve the file at `/.well-known/buyfont.json` on the HTTPS origin you control. Allow a public GET without authentication or redirects. No Buyfont account, subscription, font binaries, API keys or checkout changes are needed.

## Test a file

Run these commands separately with Node.js 22.18 or later. The first run installs the CLI. The first check reads a local file. The second makes a public request to the specified origin. Replace the example origin with yours.

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.tgz manifest ./buyfont.json
```

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.tgz seller https://example.org
```

A successful check confirms the file format and, for the live check, the origin. Review the actual product names, counting rules and agreement separately. Public tools can read the file directly. Buyfont users can [follow a domain](../../registry/README.md#publish-from-a-foundry-website) and explicitly refresh their local snapshot. Publication does not automatically change the shared directory or a built-in cart adapter.

## Ask for a directory review

[Submit the published URL](https://github.com/rileycx/buyfont/issues/new?template=listing-review.yml) with one buyer example and the result you expect. A maintainer can compare it with your site, flag conflicts and test the result before merging a change. You can also reply privately to an invitation. Only public information belongs in a GitHub issue. A listing grants no authority to charge customers, redistribute files or speak for your foundry.

## For storefront platforms

A platform serving multiple foundries can offer an optional export. Start with a single consenting store and let its owner preview the file. Export only public product identifiers, family names, canonical URLs and confirmed metrics. Leave out private catalogs, trials, store accounts, orders, cart IDs and buyer data. A shop can host the result itself.

For example, a Fontdue store with a custom website could publish the [MD Nichrome example](mass-driver/buyfont.json) after review by its owner. The same format works on a static website. Buyfont’s [current integrations](../coverage.md) are independent of this proposal.

[Full catalog format](../../registry/README.md) · [JSON Schema](../../schemas/buyfont.json) · [Separate, optional seller checkout API](../sellers.md)
