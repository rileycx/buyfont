# Use the library

Buyfont is an ESM package for Node.js 22.18+. Install the release in a project, then import the functions you need.

```sh
npm install https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.tgz
```

## Plan without credentials

```js
import { planFonts, publicCatalog } from 'buyfont';

const plan = await planFonts({ fonts: ['Söhne Buch', 'Inter Bold'], offline: true }, true);
console.log(plan.items, plan.missing);
console.log(publicCatalog().listings.length);
```

The second argument `true` selects the public catalog only. Use `offline:true` as well to disable external search. `publicCatalog()` returns a fresh v1 seller listing export. See the [portable registry](../registry/README.md) for the separate open index and checksums. Validate public manifests locally with `manifestSchema.parse(data)` or inspect a trusted HTTPS origin with `inspectFoundry(origin)`. `followFoundry(origin, refresh?)` and `unfollowFoundry(origin)` manage public local snapshots. `connectFoundry(origin, tokenEnv)` is a separate, privileged local action.

To use the smaller static pages, `lookupPrefix(family)` returns the file prefix. Validate the response with `lookupSchema` and the list of checksums with `lookupIndexSchema`. Match on the complete name. Preserve all ambiguous candidates. [HTTP example](../registry/README.md#look-up-one-family)

## Install or restore

```js
import { addFont, installProject, auditProject } from 'buyfont';

const root = process.cwd();
const result = await addFont(root, { font: 'Inter Bold' });
if ('ok' in result && result.ok) {
  console.log(result.html);
  await installProject(root, { offline: true });
  const audit = await auditProject(root);
  if (!audit.ok) throw new Error(audit.issues.join(', '));
}
```

Use `addKit(root, kitId, { profile })` for a delivered commercial kit. `localProfile(root)`, `linkProfile(root, profile)` and `unlinkProfile(root)` manage an association outside the checkout. `lockSchema` describes the file format. Install and audit additionally check identity, rights, files and hashes. [Project details](projects.md)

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

The second argument `false` disables kit downloads and seller cart creation. Public metadata lookups can still use the network. For a connected seller, `prepareCart: true` and a normal call to `requestFont` can request a final quote. The returned `reviewId` identifies a pending decision. Your app can read `view(await reconcile(reviewId))` for its status. An interactive buyer can use `buyfont review ID` on that machine. Use the [MCP server](agents.md) to request a decision directly through the agent client.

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
| `mcpConfig()`                                                 | Get a stdio configuration with absolute paths.                                                                                                                      |

The type declarations ship in `dist`. For a real merchant connection, see [buyfont/merchant](sellers.md). Review the [privacy and trust model](../SECURITY.md) before passing results to another process.
