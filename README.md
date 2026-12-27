# Buyfont

Buy web font licenses from your agent.

> Buy ABC Diatype Regular for the studio site. Check whether we already own it first.

Buyfont connects an agent to font catalogs, foundry carts and a private license library. The agent asks for missing facts together. When a seller can take payment, the buyer reviews the exact licensee and total including tax in the agent client. No separate Buyfont app or local web server is required.

[![Build and tests](https://github.com/rileycx/buyfont/actions/workflows/ci.yml/badge.svg)](https://github.com/rileycx/buyfont/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/code-MIT-black)](LICENSE)

## Connect an agent

Install the plugin in one client. You need Git, npm and [Node.js](https://nodejs.org/) 22.18 or later. Restart the client after installation.

**Codex CLI**

```sh
codex plugin marketplace add rileycx/buyfont --ref v0.6.0
codex plugin add buyfont@buyfont-tools
```

**Claude Code**

```sh
claude plugin install buyfont --marketplace rileycx/buyfont#v0.6.0
```

For any other MCP client, run this command over stdio or use the [setup guide](docs/agents.md).

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.6.0/buyfont-0.6.0.tgz mcp
```

## Try it

- **Get an open font.** “Get Inter Bold for this site. Put the website files in public/fonts/inter and wire up the CSS.”
- **Check a design.** “Which fonts does our homepage actually use? Check the studio license records before buying anything.”
- **Remember a client.** “Save a project called studio for Example Studio on example.org. We get 35,000 pageviews a month.” Only supply numbers you know. Each seller can measure usage differently.
- **Buy by name.** “Buy Söhne Buch for studio.” The agent can reuse the owner, website and current traffic figure. For a missing seller, supply the official public product URL.
- **Test a decision.** “Run the Buyfont demo purchase.” A compatible host offers a simulated order. No seller account or payment is involved.

Some foundries require a headless Chromium installation for style checks or cart preparation. The agent can run this once with permission.

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.6.0/buyfont-0.6.0.tgz install-browser
```

## How far can the agent get?

| Request                     | What the agent receives                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| Inter Bold                  | WOFF2, CSS, the original license and a list of files to copy into the site.                           |
| ABC Diatype Regular         | A Dinamo web cart for the confirmed buyer role and company tier.                                      |
| Suisse Int’l Regular        | A Swiss Typefaces cart for the exact plan and contractor coverage.                                    |
| Neue Helvetica Pro 55 Roman | A verified US MyFonts Webfonts variant for the appropriate pageview tier, subject to availability.    |
| An unfamiliar shop          | A public link for seller verification and an unsent inquiry if a quote is needed.                     |
| A connected seller          | A binding quote, a single buyer decision, submission, and recovery of the receipt, license and files. |

The [coverage report](docs/coverage.md) lists 1,620 entries across 34 sellers, example cart checks at 14 foundries, live selections at three more, and over 2,800 open families in the Fontsource catalog. The catalogs overlap. A listing alone does not guarantee an automatic purchase.

**Paid orders require a permitted checkout path.** Built-in commercial adapters stop at a selection or cart. An agent with an authorized checkout tool can continue where the seller allows. Direct submission needs a [connected seller](docs/sellers.md). No payment account comes preconfigured. Some merchants require the buyer to sign in or finish personally.

## One decision per order

The host asks the buyer to review the owner, seller, website, styles, rights, agreement, duration, renewal, masked payment method and final total including tax. A changed quote invalidates the decision. Two agents sharing a library cannot claim the same decision twice.

The MCP server exposes no approval tool. A trusted interactive client relays the human decision. If it cannot, the order stays pending for a [buyer terminal review](docs/cli.md#review-and-collect). Never let a model, automation or unattended client answer for the buyer. Keep payment credentials in the merchant or payment service.

Private records live in `~/.buyfont`. Check source agreements before reusing a license and keep receipts out of website folders. [Trust and order recovery](SECURITY.md)

## Developers

```sh
git clone https://github.com/rileycx/buyfont.git
cd buyfont
npm ci
npm run check
node dist/cli.js "ABC Diatype Regular" --json
```

[Agent tools](docs/agents.md#tool-map) · [CLI](docs/cli.md) · [JavaScript API](docs/api.md) · [Foundry integration](docs/sellers.md) · [Contributing](CONTRIBUTING.md) · [Releases](https://github.com/rileycx/buyfont/releases)

Buyfont is [MIT licensed](LICENSE). Fonts, agreements and individual purchases retain their own licenses. [Notices](docs/notices.md)
