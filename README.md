# Buyfont

**Ask for a web font by name. Get the right license and the files to use it.**

Buyfont is a local app, command-line tool and [MCP server](docs/agents.md) for designers, developers and their agents. Start with a family, a foundry link, a stylesheet or a font file.

> Buy ABC Diatype Regular for the studio website. Check whether we already own it. Show me the final total and the license owner before you pay.

[![Build and tests](https://github.com/rileycx/buyfont/actions/workflows/ci.yml/badge.svg)](https://github.com/rileycx/buyfont/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/code-MIT-black)](LICENSE)

![Buyfont’s search box, font specimens, and commercial and open font lists](docs/images/buyfont.png)

## Try it

You need [Node.js](https://nodejs.org/) 22.18 or later. Run this in a terminal to open Buyfont in your browser.

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.1.0/buyfont-0.1.0.tgz serve --open
```

Try **Fraunces** to get a real web kit. Choose **Try a demo** to review a simulated order without a payment account. Stop the local server with Ctrl+C.

For repeated use, install the [release](https://github.com/rileycx/buyfont/releases/tag/v0.1.0). The optional browser download enables the supported foundry carts.

```sh
npm install --global https://github.com/rileycx/buyfont/releases/download/v0.1.0/buyfont-0.1.0.tgz
buyfont install-browser
buyfont serve --open
```

## What happens when you ask for a font?

| Request                         | What Buyfont can do                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Inter Bold**                  | Fetch the exact open files, original license, ready-to-use CSS and source record. No payment.                        |
| **Druk Wide Super**             | Check the exact cut, web license, domain count and visitor tier. Prepare a private Commercial Type cart.             |
| **Neue Helvetica Pro 55 Roman** | Look up MyFonts’ web variant and select the smallest available pageview tier that covers the site.                   |
| **A different foundry**         | Route any public product link to the agent. Verify the seller and get the final terms through the seller’s checkout. |
| **A connected seller**          | Request a binding quote, get one human decision, recheck the quote, submit once and collect the seller’s files.      |

**Paid checkout depends on the seller.** The built-in commercial integrations prepare carts or identify listings. They stop before payment. An agent with a permitted checkout tool can finish after approval where the seller allows it. Direct submission requires an [explicitly connected seller](docs/sellers.md). No commercial seller account comes preconfigured. Some sellers require the buyer to sign in, accept terms or finish payment personally.

See the [coverage table](docs/coverage.md) for live-tested shops, what each one counts and where a handoff is required.

## Connect an agent

After installing, run `buyfont config` for your local MCP configuration, or open **Agent setup** in the app. For Codex CLI, run the following command.

```sh
codex mcp add buyfont -- buyfont mcp
```

The optional [buy-font skill](skills/buy-font/SKILL.md) teaches an agent to identify the exact family, check earlier licenses, ask for missing facts together, and finish an approved order. [Set up your agent →](docs/agents.md)

Save the facts you reuse under **License library → Saved projects**. Then ask for “Söhne Buch for project studio.” The project answers the routine questions. Verify that its traffic and company details are current.

## Use the terminal

```sh
buyfont inspect ./site.css
buyfont search "Neue Helvetica"
buyfont styles "Söhne"
buyfont "Inter" --styles "variable,variable italic" --web-only --out ./inter
```

Copy the open website files into the same folder on your site. For example, if you put them in `/fonts/`, add this link to your page head.

```html
<link rel="stylesheet" href="/fonts/fonts.css" />
```

```css
body {
  font-family: 'Inter', sans-serif;
}
```

For a commercial request, supply only verified project facts. This example uses a made-up studio, checks the local library, then asks Dinamo for a cart.

```sh
buyfont profile studio --licensee "Example Studio" --domain example.org \
  --employees 8 --role self --standard
buyfont check "ABC Diatype" --profile studio
buyfont "ABC Diatype Regular" --profile studio --prepare
```

Add `--json` for structured output. Use `buyfont --help` to see all commands. [Read the CLI guide →](docs/cli.md)

## Review once

A paid review shows the legal license owner, family, styles, website, usage limits, agreement, duration, renewal terms, payment label and **final total including tax**. A cart subtotal cannot authorize a charge. An edited quote needs a new decision. If payment is uncertain, the agent checks the original order and stops any resubmission.

![A clearly labeled local simulation with the licensee and final amount before approval](docs/images/review.png)

Review pages run on the buyer’s computer. Buyfont exposes no MCP tool for approving a payment. Use a trusted local client, and keep your payment credentials in your seller or wallet. Read the [trust and recovery guide](SECURITY.md) before connecting a real account.

## Keep the evidence

Your library lives in `~/.buyfont` by default. Keep the full ZIP private. An open kit’s **Website files** download contains only WOFF2 files, CSS and the license. For commercial fonts, follow the seller’s hosting terms and keep receipts, order records and private download links out of the site.

## Build and contribute

```sh
git clone https://github.com/rileycx/buyfont.git
cd buyfont
npm ci
npm run check
npm start -- --open
```

- [Add a seller or improve a listing](CONTRIBUTING.md)
- [Integrate a foundry in your own store](docs/sellers.md)
- [Use the library from JavaScript or TypeScript](docs/api.md)

Buyfont code is [MIT licensed](LICENSE). Fonts, agreements and individual purchases retain their own licenses. [Bundled assets and notices](docs/notices.md)
