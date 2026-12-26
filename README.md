# Buyfont

**Select text on a website or ask your agent to buy a web font by name.**

Buyfont is a local app, command-line tool and [MCP server](docs/agents.md) for designers, developers and their agents. Find the official seller, check what you already own, and review one exact order. Open fonts come with ready-to-use files. Paid checkout depends on the seller.

> Buy ABC Diatype Regular for the studio website. Check whether we already own it. Show me the final total and the license owner before you pay.

[![Build and tests](https://github.com/rileycx/buyfont/actions/workflows/ci.yml/badge.svg)](https://github.com/rileycx/buyfont/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/code-MIT-black)](LICENSE)

![Buyfont’s search box, font specimens, and commercial and open font lists](docs/images/buyfont.png)

[Watch the 29-second walkthrough](https://github.com/rileycx/buyfont/releases/download/v0.5.0/buyfont-walkthrough.mp4) · [See seller coverage](docs/coverage.md) · [Download the release](https://github.com/rileycx/buyfont/releases/tag/v0.5.0)

## Try it

| Start here                 | How to use it                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **I see a font I like**    | Install the [Chrome picker](docs/picker.md), select text, and click **Copy for agent**.                                      |
| **I want to ask my agent** | [Install the Codex or Claude Code plugin](#connect-an-agent) or use the [desktop MCP bundle](docs/agents.md#desktop-bundle). |
| **I’m working in Figma**   | Paste CSS or [choose styles from selected layers](docs/figma.md). Copy just the font details for your agent.                 |
| **I have a file**          | Choose **Identify a font** and drop in stylesheets or font files. Compare them with your saved kits.                         |

You need [Node.js](https://nodejs.org/) 22.18 or later. Run this in a terminal to open Buyfont in your browser.

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.5.0/buyfont-0.5.0.tgz serve --open
```

Try **Fraunces** to get a real web kit. Choose **Try a demo** to review a simulated order without a payment account. Stop the local server with Ctrl+C.

For repeated use, install the [release](https://github.com/rileycx/buyfont/releases/tag/v0.5.0). The optional browser download enables the supported foundry carts.

```sh
npm install --global https://github.com/rileycx/buyfont/releases/download/v0.5.0/buyfont-0.5.0.tgz
buyfont install-browser
buyfont serve --open
```

## What happens when you ask for a font?

The release checks covered carts at **14 commercial foundries**, style checks at DJR, Lineto and Pangram Pangram, MyFonts web variants and a live Fontsource catalog of **over 2,800 open families**. The [coverage table](docs/coverage.md) lists each tested example. You can give the agent a public product link for any shop.

| Request                         | What Buyfont can do                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Inter Bold**                  | Fetch the exact open files, original license, ready-to-use CSS and source record. No payment.                        |
| **Druk Wide Super**             | Check the exact cut, web license, domain count and visitor tier. Prepare a private Commercial Type cart.             |
| **Neue Helvetica Pro 55 Roman** | Look up MyFonts’ web variant and select the smallest available pageview tier that covers the site.                   |
| **Recoleta Basic Regular**      | Prepare Latinotype’s annual web option after confirming the duration and monthly pageviews.                          |
| **Suisse Int’l Regular**        | Build a Swiss Typefaces cart for the licensed entity and confirm whether contractors need the Sharing Extension.     |
| **PP Neue Montreal Bold**       | Check a web-only tier and its current price. Verify the combined traffic and order total with Pangram Pangram.       |
| **Forma DJR**                   | Check a specific style or package at the current visitor and desktop tier. Confirm the total with DJR.               |
| **LL Circular**                 | Check the requested cuts on Lineto’s live pricing page. Verify older editions separately.                            |
| **A different foundry**         | Route any public product link to the agent. Verify the seller and get the final terms through the seller’s checkout. |
| **A connected seller**          | Request a binding quote, get one human decision, recheck the quote, submit once and collect the seller’s files.      |

**Paid checkout depends on the seller.** The built-in commercial integrations prepare carts or identify listings. They stop before payment. An agent with a permitted checkout tool can finish after approval where the seller allows it. Direct submission requires an [explicitly connected seller](docs/sellers.md). No commercial seller account comes preconfigured. Some sellers require the buyer to sign in, accept terms or finish payment personally.

See the [coverage table](docs/coverage.md) for live-tested shops, what each one counts and where a handoff is required.

## Connect an agent

Install the [plugin](plugins/buyfont) in one client. It includes the [buy-font skill](skills/buy-font/SKILL.md) and uses npx to start the 11 local tools. You need Node.js 22.18 or later. Restart the client after installing.

**Codex CLI**

```sh
codex plugin marketplace add rileycx/buyfont --ref v0.5.0
codex plugin add buyfont@buyfont-tools
```

**Claude Code**

```sh
claude plugin install buyfont --marketplace rileycx/buyfont#v0.5.0
```

For other clients, use **Agent setup** in the local app, run `buyfont config` after installing the CLI, or read the [setup guide](docs/agents.md). Foundry cart preparation also needs [Chromium](docs/agents.md#desktop-bundle).

Save the facts you reuse under **License library → Saved projects**. Then ask for “Söhne Buch for project studio.” The project answers the routine questions. Verify that its traffic and company details are current.

## Use the terminal

```sh
buyfont inventory ./src ./public/fonts --profile studio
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

Need a custom quote? Choose **Ask for a quote** on a license form or seller handoff, or run `buyfont inquiry "Suisse Intl Regular" --profile studio`. Review the editable draft before sharing it. Buyfont sends no email.

Add `--json` for structured output. Use `buyfont --help` to see all commands. [Read the CLI guide →](docs/cli.md)

## Check a project before buying

Run `buyfont inventory ./src ./public/fonts` for a local report. Add `--profile studio` to check earlier purchases for that client and site. See the primary CSS families, fallback choices, imports, local font metadata and WOFF2 files that match saved copies byte for byte. A match is a reason to verify the original terms. A missing record does not mean you need a new license.

The app’s **Identify a font** view can copy a review request for your agent without including file paths, project details or families found only as fallbacks. [How inspection works →](docs/cli.md#check-a-project)

## Review once

If the checkout offers several payment methods at the same total, choose one on the approval page. Only the masked labels come into Buyfont. The agent must match the method you chose before paying.

A paid review shows the legal license owner, family, styles, website, usage limits, agreement, duration, renewal terms, payment label and **final total including tax**. A cart subtotal cannot authorize a charge. An edited quote needs a new decision. If payment is uncertain, the agent checks the original order and stops any resubmission.

![A clearly labeled local simulation with the licensee and final amount before approval](docs/images/review.png)

Review pages run on the buyer’s computer. Buyfont exposes no MCP tool for approving a payment. Use a trusted local client, and keep your payment credentials in your seller or wallet. Read the [trust and recovery guide](SECURITY.md) before connecting a real account.

## Keep the evidence

Your library lives in `~/.buyfont` by default. Search by client, domain, family, style or order number. Add earlier purchases from a [seller ZIP or individual documents](docs/cli.md#import-a-purchase). Imported records stay marked unverified. Keep the full ZIP private. An open kit’s **Website files** download contains only WOFF2 files, CSS and the license. For commercial fonts, follow the seller’s hosting terms and keep receipts, order records and private download links out of the site.

## Build and contribute

```sh
git clone https://github.com/rileycx/buyfont.git
cd buyfont
npm ci
npm run check
npm start -- --open
```

- [Request a missing font or foundry](https://github.com/rileycx/buyfont/issues/new?template=foundry.yml) or [report a changed storefront](https://github.com/rileycx/buyfont/issues/new?template=storefront.yml) with public links only
- [Add a seller or improve a listing](CONTRIBUTING.md)
- [Integrate a foundry in your own store](docs/sellers.md)
- [Use the library from JavaScript or TypeScript](docs/api.md)

Buyfont code is [MIT licensed](LICENSE). Fonts, agreements and individual purchases retain their own licenses. [Bundled assets and notices](docs/notices.md)
