# Command-line guide

Use Node.js 22.18 or later with npm.

```sh
npm install --global https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.tgz
```

Run `buyfont --help` for a summary or `buyfont --version` for the installed version. In a built checkout, `node dist/cli.js` is equivalent to `buyfont`.

## Research a list

```sh
buyfont plan "Söhne Buch" "GT America" "Inter Bold" --offline
buyfont plan "Berkeley Mono" --license-class commercial --company-employees 12 --offline
buyfont plan "Suisse Intl" "ABC Diatype" --profile studio
buyfont plan "Gotham Book" "Futura" "SF Pro" --offline
buyfont search "Klavika" --offline --json
```

`plan` takes 1–25 separately quoted requests and returns JSON. It checks the first-party or public listing, seller questions and in-scope local records. Each item has its own result and `missing` groups outstanding fields. It cannot start a checkout. `--offline` disables network lookups. Without that flag, unfamiliar names can go to public search providers.

## Install a project

```sh
buyfont add "Inter Bold"
buyfont add --kit KIT_ID --profile studio
buyfont install
buyfont install --offline
buyfont audit
```

These commands use the current directory unless you pass `--project PATH`. `add` can acquire open web fonts or reuse eligible purchased files. `install` restores `fonts.lock`. Both return the path to the generated stylesheet. Inspect the JSON result for any missing information or blocked cases. `audit` checks file integrity, private proof, usage and dates. Failures exit nonzero. See [project setup](projects.md) for deployment and privacy.

## Use an independent seller

```sh
buyfont manifest
buyfont manifest ./buyfont.json
buyfont seller https://example.org
buyfont follow https://example.org
buyfont follow https://example.org --refresh
buyfont unfollow https://example.org
```

Substitute the seller’s verified origin. `manifest` prints an example or validates a local file. `seller` reads one [public manifest](../registry/README.md). `follow` keeps the listings on this device for future offline searches. Neither enables checkout. For an opt-in account connection see the [seller guide](sellers.md#configure-the-buyer). Only the buyer or a trusted administrator should configure a merchant.

## Find and inspect

```sh
buyfont search "Graphik"
buyfont styles "ABC Diatype Mono"
buyfont inspect ./site.css ./Heading.woff2
buyfont "https://klim.co.nz/fonts/soehne/"
buyfont "Example Sans" --seller https://seller.example/type/example-sans
```

`inspect` reads family and style hints locally from CSS, WOFF, WOFF2, TTF and OTF. It does not follow imports, load remote URLs, identify lettering in a bitmap or prove ownership. Files under 16 MB are supported, with a 2 MB limit for CSS. Use public product links only. For a family named after a command, use `buyfont buy "Family"`.

## Check a project

```sh
buyfont inventory ./src ./public/fonts
buyfont inventory ./src ./public/fonts --profile studio --json
buyfont inventory ./styles ./fonts --licensee "Example Studio" --domain example.org
```

Inventory reads explicit files and folders locally. It groups CSS families, `@font-face` rules, font metadata and [Google Fonts CSS imports](https://developers.google.com/fonts/docs/css2) without loading a page. Static CSS cannot determine what the browser actually rendered. It may miss dynamically generated declarations, aliases or styles in other files. A fallback may be unused. Verify actual usage before buying.

- **Identical file** means a project WOFF2 matched a verified copy of a file in a local kit. **Family name only** means the name matched without establishing a byte match. A different subset or version may produce different files.
- **Project records** need both the legal owner and domain. With either missing, the search covers only open kits. Imported purchases remain unverified. Check the agreement, term, traffic limit, domain and receipt yourself.
- **Style warning** appears when a common subfamily label such as Regular and its [OpenType weight](https://learn.microsoft.com/en-us/typography/opentype/spec/os2#usweightclass) disagree. The exact seller style takes precedence for purchasing.

The CLI accepts up to 32 paths and checks up to 250 CSS and font files, 64 MB total, 12 directory levels and 400 grouped families per run. It skips symlinks, hidden directory entries, `node_modules` and the private library. Each stylesheet is limited to 100 distinct families and 30 style hints per family. Check `limitReached`, reported omissions and large folders.

## Ask for a quote

```sh
buyfont inquiry "Suisse Intl Regular" --profile studio
buyfont inquiry "Example Serif" --seller https://seller.example/type/example-serif --styles Bold --json
```

This prints a draft without preparing a cart or emailing the seller. A name search can consult the usual public catalogs. If the seller is unclear, verify the official product page first. Add any missing license details and check the recipient before sharing. Buyfont leaves URL query parameters, fragments, payment details, cart links and unrelated usage metrics out of the draft. You can draft with partial details.

## Get an open web kit

```sh
buyfont "Instrument Serif" --styles "400,400 italic" --out ./kit
buyfont "Inter" --styles "variable,variable italic" --subsets latin,latin-ext --web-only --out ./web
buyfont "Noto Sans JP" --styles 400 --subsets japanese,latin --json
```

With no selection, Buyfont prefers an available regular weight at the provider’s default subset. Inspect the returned selection. Choose the scripts the site actually uses. Static styles and variable weights require separate kits. A single kit may contain up to 40 font files. The source is pinned per download. A later request can resolve to a newer version.

The private copy is always saved first. `--out` creates a new directory whose parent already exists. It will never overwrite a folder. `--web-only` is restricted to open kits and writes only CSS, font files and the license. Keep the filenames together. `fonts.css` uses relative URLs.

## Link a directory

```sh
buyfont project studio
buyfont project
buyfont project --unlink
```

First create the named profile with the verified owner and domain. Linking, inspecting or unlinking a directory affects only this buyer’s local library. Use `--project PATH` to select another folder explicitly. Recheck saved counts when traffic, staffing or the seller’s definitions change.

## Save license details

```sh
buyfont profile studio --licensee "Example Studio" --domain example.org \
  --employees 8 --pageviews 35000 --visitors 18000 --role self --standard
buyfont profiles
buyfont profile studio
buyfont check "ABC Diatype" --profile studio
```

The first command creates or replaces the entire named profile. The next two list names and read one project. Override individual facts on a purchase command. Use the actual end client’s legal name when purchasing on behalf of a client. Never infer usage from a different metric.

| Flag                             | Meaning                                                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--licensee`                     | Legal entity or person that should hold the license                                                                                                                 |
| `--domain`                       | One website hostname, without a path                                                                                                                                |
| `--role self` or `--role client` | Whether the buyer is the owner or acts for a client                                                                                                                 |
| `--employees`                    | Staff count under this seller’s definition                                                                                                                          |
| `--pageviews`                    | Monthly page loads                                                                                                                                                  |
| `--visitors`                     | Monthly visitors under the seller’s counting method                                                                                                                 |
| `--standard` or `--enterprise`   | Confirmed Dinamo eligibility. See [coverage](coverage.md).                                                                                                          |
| `--term`                         | Seller’s license duration. Use `Annual` for the tested Latinotype cart. Identity Letters offers `1 year`, `3 years`, `5 years` or `Perpetual`.                      |
| `--views`                        | Monthly views under JTD’s definition. Confirm these separately from visitors or pageviews.                                                                          |
| `--computers`                    | Computers for JTD or DJR. Enter 0 for confirmed web-only use. The smallest available desktop tier is still included.                                                |
| `--license-class`                | `personal` or `commercial` only if the seller makes that distinction, such as Berkeley Mono. Confirm the company’s actual `--company-employees` for commercial use. |
| `--new-license`                  | Ask for new rights only after explicitly reviewing prior orders. An unresolved purchase still blocks another overlapping attempt.                                   |
| `--swiss-plan`                   | Choose `personal`, `company` or `group` for Swiss Typefaces. Groups need a quote.                                                                                   |
| `--company-employees`            | Total staff of the single company licensed by Swiss Typefaces. Saved group headcounts are ignored here.                                                             |
| `--sharing` or `--no-sharing`    | Include or exclude the Sharing Extension on that company’s license.                                                                                                 |
| `--use`                          | Defaults to `web`. Other uses can require manual review.                                                                                                            |

## Prepare a commercial checkout

```sh
buyfont "ABC Diatype Regular" --profile studio
buyfont "ABC Diatype Regular" --profile studio --prepare --json
buyfont "Söhne" --styles "Buch,Fett" --profile studio --prepare
buyfont "Druk Wide Super" --profile studio --prepare
buyfont "Neue Helvetica Pro 55 Roman" --profile studio
buyfont "Recoleta Basic Regular" --term Annual --profile studio --prepare
buyfont "Allrounder Grotesk Regular" --term "3 years" --profile studio --prepare
buyfont "Suisse Intl Regular" --swiss-plan company --company-employees 33 --no-sharing --profile studio --prepare
buyfont "PP Neue Montreal" --styles Regular,Bold --pageviews 22500 --profile studio
buyfont "Forma DJR" --styles "Forma DJR Starter Pack" --visitors 20000 --computers 0 --licensee "Example Studio" --domain example.org
buyfont "LL Circular" --styles Regular,Bold --pageviews 15000 --licensee "Example Studio" --domain example.org
buyfont "Oculi Display Regular" --views 72000 --computers 7 --profile studio --prepare
```

Run `buyfont install-browser` before reading styles or preparing a cart at a browser-based shop. The first command can tell you what is missing. `--prepare` authorizes an anonymous cart or a quote from your connected seller. This may send the client’s name, pricing tier or requested license details to that seller. The MyFonts lookup selects a variant directly. Follow the [seller-specific notes](coverage.md) before opening a checkout.

For scripting, `--json` emits a plan with `status` and `message`. Check the status even if the process exited successfully. A question or a manual handoff is a valid result. Errors exit nonzero. Keep output containing project facts and cart links private. Node can write SQLite warnings to standard error.

For DJR, Lineto and Pangram Pangram, complete requests check current styles without creating a cart. The `manual_review` plan includes `selection` only after that check. A price on a product page is provisional. For an assisted purchase, [review terms](agents.md#let-the-buyer-choose-a-payment-method) can include payment choices.

## Review and collect

```sh
buyfont demo --json
buyfont orders
buyfont status REVIEW_ID
buyfont review REVIEW_ID
buyfont list
buyfont export KIT_ID --out ./private-copy
```

`demo`, `review FILE.json` and a connected quote return a pending ID and exit. For an existing ID, **only the buyer** should run `buyfont review REVIEW_ID` in their terminal. The command prints the licensee, final total, term, renewal, seller agreement and payment label. Follow the prompt to choose one exact option. Enter alone leaves the request pending. Piped input cannot approve. `--json` never asks for a decision.

Until the agent claims an assisted approval, the buyer can run the same command to withdraw it. For an uncertain attempt, first check the seller order. Only after expiry and seller confirmation of no order or charge may the buyer close it. See [recovery](../SECURITY.md#recover-an-order). Agents should use `status` and the [claim, record and collect procedure](../skills/buy-font/references/cli.md).

## Import a purchase

To file an earlier order, keep the private details in a JSON file matching [this example](../examples/import.json) and use the original documents.

```sh
buyfont import ./details.json --bundle ./seller.zip
buyfont import ./details.json --bundle ./webfonts.zip --receipt ./invoice.pdf
buyfont import ./details.json --receipt ./invoice.pdf --license ./license.txt \
  --file ./Regular.woff2 --file ./Bold.woff2
```

A single ZIP can include webfonts and the original proof. Buyfont looks for a clearly named receipt or invoice and a license, licence or EULA in PDF or plain text. Attach any missing or ambiguous document separately. Explicit documents take precedence. Buyfont keeps the selected files, the original archive’s SHA-256 checksum and an index of their paths in `delivery.json`. Keep the original archive.

Use one ZIP and up to 32 attachments, each under 16 MB. The CLI and inbox allow 58 MB total. A ZIP may have up to 512 entries. Selected files must fit within 58 MB after expansion. Duplicate filenames, protected archives and unsupported files may require individual uploads. Installer scripts, nested archives, OTF and TTF files stay out of the library.

Imports are unverified records. Keep the vendor’s untouched originals. Use `BUYFONT_HOME` to select a different private library directory. Ensure your terminal and agent use the same location. Avoid shared or publicly synced directories.
