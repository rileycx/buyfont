# Buyfont

An open web font registry and agent tools for licensing and installing fonts.

> Buy Söhne Buch for this site. Check whether we already have a license, then install it.

Buyfont finds the seller, checks existing orders and asks for missing details together. A connected seller can return the exact licensee and total including tax for **one buyer decision**. After delivery, Buyfont keeps the proof private and generates the website files.

[![Build and tests](https://github.com/rileycx/buyfont/actions/workflows/ci.yml/badge.svg)](https://github.com/rileycx/buyfont/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/code-MIT-black)](LICENSE)

[For designers](docs/designers.md) · [For foundries](docs/foundries/README.md) · [Use the registry](registry/README.md) · [Connect an agent](docs/agents.md) · [See coverage](docs/coverage.md) · [Integrate a store](docs/sellers.md)

## Try it without an account

Try a [public JSON lookup](registry/README.md#look-up-one-family) without installing Buyfont. For Gotham, read `go.json` and match the full name.

```sh
curl -fsSL https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/lookup/go.json |
  jq '.entries[] | select(.name == "Gotham")'
```

For an agent with web access, [llms.txt](https://raw.githubusercontent.com/rileycx/buyfont/main/llms.txt) explains how to look up any family. For local use, look up three families without contacting any seller. The first run downloads Buyfont and its dependencies. Use [Node.js](https://nodejs.org/) 22.18 or later.

```sh
npx --yes https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.tgz plan "Söhne Buch" "GT America" "Inter Bold" --offline
```

The same request can need three different answers. [Klim](https://klim.co.nz/licences/web-fonts/) sizes the web license by pageviews. [Grilli Type](https://www.grillitype.com/support) uses unique visitors. For [Inter](https://fontsource.org/fonts/inter/license), the agent can fetch the open web files and license directly.

## Give it to your agent

Install the plugin in one client with Git, npm and Node.js on your path. Restart the client after installation.

**Codex CLI**

```sh
codex plugin marketplace add rileycx/buyfont --ref v0.8.0
codex plugin add buyfont@buyfont-tools
```

**Claude Code**

```sh
claude plugin install buyfont --marketplace rileycx/buyfont#v0.8.0
```

For other clients use [MCP over stdio](docs/agents.md), the [desktop bundle](https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-0.8.0.mcpb) or the [agent skill](skills/buy-font/SKILL.md). Use `buyfont mcp --offline` for a single public research tool without access to your orders or projects.

## What an agent can finish

| Ask                                                       | Result                                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| “Use Inter Bold for the headings.”                        | Original WOFF2, license notice, CSS and `fonts.lock`. The agent links the stylesheet and verifies the site.        |
| “Remember Example Studio on example.org for this folder.” | Local project details for repeat requests. Add usage figures only when known.                                      |
| “Do we already own this font?”                            | Match the family, owner and site. Check saved files, rights, dates and usage caps before buying again.             |
| “Which Futura?”                                           | Compare publisher and edition. Use only a confirmed listing.                                                       |
| “Buy Gotham Book.”                                        | Check the individual MyFonts Webfonts variant and the smallest available tier covering the stated traffic.         |
| “Buy ABC Diatype Regular.”                                | Prepare a Dinamo cart after confirming role, company size and eligibility. Verify the live checkout before paying. |
| “Buy from my connected foundry.”                          | Review one exact order in a trusted client. The seller can settle, issue the license and return the files.         |
| “Restore this checkout and audit the fonts.”              | Restore the exact pinned files and check the original proof for commercial fonts. No new order.                    |

**Current limits.** The built-in commercial adapters support 14 foundries with carts and five more with live product selections. For 95 MyFonts collections the agent can check the publisher and, where possible, look up an exact US web variant. A permitted checkout tool can continue an assisted order. Some sellers require sign-in, a custom quote or buyer action. Direct payment requires a separately [connected seller](docs/sellers.md). The end-to-end payment test uses a reference foundry and a Stripe sandbox. No commercial seller account comes connected.

Keep checkout links private. Only the buyer may authorize payment. A changed quote requires a new decision. When payment is uncertain, recover the original order with `purchase_status`. [Trust and order recovery](SECURITY.md)

## Use the data independently

The [public index](https://raw.githubusercontent.com/rileycx/buyfont/main/registry/v1/index.json) covers **1,743 listings at 36 sellers** and a separate **2,899-family Fontsource snapshot**. The sets overlap. The [downloadable registry](https://github.com/rileycx/buyfont/releases/download/v0.8.0/buyfont-registry-v1.zip) contains JSON, schemas and an example. Anyone can mirror it, [contribute a listing](CONTRIBUTING.md) or publish `/.well-known/buyfont.json` on their own domain. A public listing never enables payment. Fontdue is one supported storefront platform.

## How much does it help?

In [one 100-request benchmark](benchmark/README.md), agents identified the intended seller and licensing metric more often with Buyfont available. Each client ran ten batches of ten known requests in each condition.

| Client      | Web alone | Web and Buyfont | Total time across batches |
| ----------- | --------: | --------------: | ------------------------: |
| Codex CLI   |    89/100 |         100/100 |             513 s → 151 s |
| Claude Code |    93/100 |          96/100 |             609 s → 138 s |

This measures initial lookup on a selected set of known listings. Payment, legal suitability and unknown sellers need separate verification. [Inspect the requests](benchmark/cases.mjs) or [rescore the saved run](benchmark/score.mjs).

## Develop

```sh
git clone https://github.com/rileycx/buyfont.git
cd buyfont
npm ci
npm run check
npm run test:checkout
```

[Project setup](docs/projects.md) · [Agent tools](docs/agents.md#tool-map) · [CLI](docs/cli.md) · [JavaScript API](docs/api.md) · [Releases](https://github.com/rileycx/buyfont/releases)

[MIT](LICENSE) covers Buyfont code and original contributions. Individual fonts, agreements and purchases retain their own licenses. [Notices](docs/notices.md)
