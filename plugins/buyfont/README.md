# Buyfont for agents

Ask your agent to get a web font from its name or a public product page. Buyfont can read CSS, check local license records, collect open web kits, prepare supported foundry carts and draft quote requests.

## Install

In Claude Code, run the following command.

```text
/plugin install buyfont --marketplace rileycx/buyfont#v0.8.0
```

For Codex CLI, run these commands in a terminal.

```sh
codex plugin marketplace add rileycx/buyfont --ref v0.8.0
codex plugin add buyfont@buyfont-tools
```

Restart the client or reload its plugins. Choose a single installation per client to avoid duplicate tool entries.

## Try it

Ask “Install Inter Bold for headlines on this site, link the stylesheet and check the font loads.” For a simulation, ask “Show me a Buyfont demo order.” To prepare paid fonts, start with “Find ABC Diatype Regular for my studio website. Check existing licenses and show me the licensee and total before paying.”

The plugin adds a skill and starts a local MCP server with `npx`. It needs Node.js 22.18 or later and npm on the client’s PATH. The first start fetches the versioned package from GitHub and its dependencies from npm. Some foundry carts also need the [optional Chromium download](https://github.com/rileycx/buyfont/blob/main/docs/agents.md).

A project install uses the single local folder supplied by the client. Check the [project guide](https://github.com/rileycx/buyfont/blob/main/docs/projects.md) for path selection, `fonts.lock`, restoring a new checkout and keeping original receipts private. For data without accounts or plugins, download the [open registry](https://github.com/rileycx/buyfont/tree/main/registry).

## Trust and payment

Buyfont keeps kits, reviews and project details in `~/.buyfont`. Only the buyer can confirm an order through the trusted agent host. A client without native confirmation leaves it pending for the buyer’s terminal. A quote or prepared cart cannot authorize a payment. Completing an approved order requires an authorized checkout tool or a separately configured seller. A merchant may require the buyer to finish personally.

Review the [installation and removal guide](https://github.com/rileycx/buyfont/blob/main/docs/agents.md) and [data handling](https://github.com/rileycx/buyfont/blob/main/SECURITY.md). Online lookups and downloads can contact Fontsource, jsDelivr and Shop. Storefronts may load third parties. Separately configured sellers determine their own hostnames. Keep credentials, private links and receipts out of prompts.
