# Command-line guide

Install the [release](../README.md#try-it). Run `buyfont --help` for a summary or `buyfont --version` for the installed version. In a built checkout, `node dist/cli.js` is equivalent to `buyfont`.

## Find and inspect

```sh
buyfont search "Graphik"
buyfont styles "ABC Diatype Mono"
buyfont inspect ./site.css ./Heading.woff2
buyfont "https://klim.co.nz/fonts/soehne/"
buyfont "Example Sans" --seller https://seller.example/type/example-sans
```

`inspect` reads family and style hints locally from CSS, WOFF, WOFF2, TTF and OTF. It does not follow imports, load remote URLs, identify lettering in a bitmap or prove ownership. Files under 16 MB are supported, with a 2 MB limit for CSS. Use public product links only. For a family named after a command, use `buyfont buy "Family"`.

## Get an open web kit

```sh
buyfont "Instrument Serif" --styles "400,400 italic" --out ./kit
buyfont "Inter" --styles "variable,variable italic" --subsets latin,latin-ext --web-only --out ./web
buyfont "Noto Sans JP" --styles 400 --subsets japanese,latin --json
```

With no selection, Buyfont prefers an available regular weight at the provider’s default subset. Inspect the returned selection. Choose the scripts the site actually uses. Static styles and variable weights require separate kits. A single kit may contain up to 40 font files. The source is pinned per download. A later request can resolve to a newer version.

The private copy is always saved first. `--out` creates a new directory whose parent already exists. It will never overwrite a folder. `--web-only` is restricted to open kits and writes only CSS, font files and the license. Keep the filenames together. `fonts.css` uses relative URLs.

## Save license details

```sh
buyfont profile studio --licensee "Example Studio" --domain example.org \
  --employees 8 --pageviews 35000 --visitors 18000 --role self --standard
buyfont profiles
buyfont profile studio
buyfont check "ABC Diatype" --profile studio
```

The first command creates or replaces the entire named profile. The next two list names and read one project. Override individual facts on a purchase command. Use the actual end client’s legal name when purchasing on behalf of a client. Never infer usage from a different metric.

| Flag                             | Meaning                                                    |
| -------------------------------- | ---------------------------------------------------------- |
| `--licensee`                     | Legal entity or person that should hold the license        |
| `--domain`                       | One website hostname, without a path                       |
| `--role self` or `--role client` | Whether the buyer is the owner or acts for a client        |
| `--employees`                    | Staff count under this seller’s definition                 |
| `--pageviews`                    | Monthly page loads                                         |
| `--visitors`                     | Monthly visitors under the seller’s counting method        |
| `--standard` or `--enterprise`   | Confirmed Dinamo eligibility. See [coverage](coverage.md). |
| `--use`                          | Defaults to `web`. Other uses can require manual review.   |

## Prepare a commercial checkout

```sh
buyfont "ABC Diatype Regular" --profile studio
buyfont "ABC Diatype Regular" --profile studio --prepare --json
buyfont "Söhne" --styles "Buch,Fett" --profile studio --prepare
buyfont "Druk Wide Super" --profile studio --prepare
buyfont "Neue Helvetica Pro 55 Roman" --profile studio
```

Run `buyfont install-browser` before reading styles or preparing a cart at a browser-based shop. The first command can tell you what is missing. `--prepare` authorizes an anonymous cart or a quote from your connected seller. This may send the client’s name, pricing tier or requested license details to that seller. The MyFonts lookup selects a variant directly. Follow the [seller-specific notes](coverage.md) before opening a checkout.

For scripting, `--json` emits a plan with `status` and `message`. Check the status even if the process exited successfully. A question or a manual handoff is a valid result. Errors exit nonzero. Keep output containing project facts and cart links private. Node can write SQLite warnings to standard error.

## Review and collect

```sh
buyfont demo --open
buyfont orders
buyfont status REVIEW_ID
buyfont review REVIEW_ID --open
buyfont list
buyfont export KIT_ID --out ./private-copy
```

The local app, demo, direct order and review commands keep the server alive while the buyer reviews the order. Use Ctrl+C to stop. A later `review REVIEW_ID` can reopen an existing decision. An expired or consumed approval cannot be reused. For an agent-assisted order, follow the [claim, record and collect procedure](../skills/buy-font/references/cli.md).

To file an earlier order, keep the private details in a JSON file matching [this example](../examples/import.json) and use the original documents.

```sh
buyfont import ./details.json --receipt ./invoice.pdf --license ./license.txt \
  --file ./Regular.woff2 --file ./Bold.woff2
```

Imports are unverified records. Keep the vendor’s untouched originals. Use `BUYFONT_HOME` to select a different private library directory. Ensure your terminal, agent and app use the same location. Avoid shared or publicly synced directories.
