# Use the library

Buyfont is an ESM package for Node.js 22.18+. Install the release in a project, then import the functions you need.

```sh
npm install https://github.com/rileycx/buyfont/releases/download/v0.4.0/buyfont-0.4.0.tgz
```

## Fetch website files

```js
import { requestFont, exportKit } from 'buyfont';

const request = { font: 'Inter', styles: ['400', '700'], subsets: ['latin'] };
const plan = await requestFont(request);

if (plan.status === 'delivered' && plan.kit?.kind === 'open') {
  const folder = await exportKit(plan.kit.id, './inter', { webOnly: true });
  console.log(folder);
} else {
  console.log(plan.status, plan.questions ?? plan.message);
}
```

## Preview a purchase

```js
import { existingLicense, fontOptions, requestFont } from 'buyfont';

const scope = { licensee: 'Example Studio', domain: 'example.org' };
const records = await existingLicense({ family: 'Söhne', ...scope });
if (records.length) {
  console.log('Check existing rights before ordering.');
} else {
  const options = await fontOptions('foundry:klim:soehne');
  console.log(options.options?.styles);
  const preview = await requestFont({ font: 'Söhne Buch', ...scope, monthlyPageviews: 35000 }, false);
  console.log(preview.status, preview.questions ?? preview.message);
}
```

The second argument `false` disables kit downloads and seller cart creation. Public metadata lookups can still use the network. For a connected seller, `prepareCart: true` and a normal call to `requestFont` can request a final quote. The CLI and MCP server open the review server automatically. In your own app, pass the returned `reviewId` to `reviewLink`.

```js
import { demoRequest, requestFont, serve, reconcile, view } from 'buyfont';

const { reviewId } = await requestFont(demoRequest());
const review = await serve({ reviewOnly: true });
console.log(review.reviewLink(reviewId));
// Present the link privately to the buyer. Keep the process running until the buyer is done.
// Fetch the result with await view(await reconcile(reviewId)), then call review.close().
```

An open web kit can also have a scoped, local download page. A buyer can inspect the saved files, switch among the selected weights and scripts, and copy CSS without a new network request to the seller.

```js
import { requestFont, serve } from 'buyfont';

const result = await requestFont({ font: 'Inter Bold' });
if (result.kit?.kind === 'open') {
  const app = await serve({ reviewOnly: true });
  console.log(await app.websiteLink(result.kit.id));
  // Call app.close() when the buyer finishes.
}
```

## Entry points

| Function                                                      | Behavior                                                                                                                                                            |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `findFonts(query)`, `fontOptions(name)`                       | Search or inspect current selections.                                                                                                                               |
| `inspectCSS(text)`, `inspectFile(filename, buffer)`           | Identify local family hints.                                                                                                                                        |
| `inventoryPaths(paths, project?)`                             | Read CSS and font files in selected local folders. Match saved files by name and bytes. Pass a licensee and domain for private records.                             |
| `inventory(files, project?)`                                  | Inspect an iterable of `{name, bytes}` objects. Use `inventoryText(report)` for a summary or `inventoryTask(report)` for the agent request.                         |
| `draftInquiry(input)`                                         | Resolve a listing and draft a request without preparing a cart, contacting the product page or creating an approval.                                                |
| `composeInquiry(font, request)`                               | Build a plain-text subject and body for a seller. Sends nothing.                                                                                                    |
| `requestFont(input, buy?)`                                    | Validate a [purchase request](../schemas/purchase.json) and return a discriminated status.                                                                          |
| `existingLicense(query)`                                      | Match family, owner and website against local records.                                                                                                              |
| `agentTask(plan)`                                             | Build a handoff with a public product URL. Keeps the private cart link separate.                                                                                    |
| `importProof(info, files)`                                    | File [purchase details](../schemas/import.json) with a map of named buffers. Use a seller ZIP or separate license and receipt.                                      |
| `listKits()`, `readKit(id)`                                   | Read private library metadata.                                                                                                                                      |
| `zipKit(id, options?)`, `exportKit(id, target, options?)`     | Verify hashes and copy the named files. Pass `{ webOnly: true }` for an open website export.                                                                        |
| `askAgentReview(terms)`, `claimReview(id, currentTerms)`      | Request a buyer decision using [review terms](../schemas/review-terms.json) and consume one matching assisted approval with [current terms](../schemas/terms.json). |
| `reportOrder(id, order)`, `inbox(review)`, `collectOrder(id)` | Record the order, obtain the inbox and file the original proof.                                                                                                     |
| `reconcile(id)`, `view(review)`, `recentReviews()`            | Recover or read order status without submitting another payment.                                                                                                    |
| `serve(options?)`, `mcpConfig()`                              | Start the local interface or get an MCP configuration.                                                                                                              |

The type declarations ship in `dist`. For a real merchant connection, see [buyfont/merchant](sellers.md). Review the [privacy and trust model](../SECURITY.md) before passing results to another process.
