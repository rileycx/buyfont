# Does a catalog help an agent choose the right license?

We ran the same 100 webfont research requests with and without Buyfont in Codex CLI and Claude Code on December 27, 2026 UTC. A correct answer needed **both the original seller's domain and the primary sizing unit**. For a free open-source font, the prompt required `open` in both fields.

| Client      | Tools available | Correct pairs / 100 | Commercial / 85 | Open / 15 | Elapsed | Web calls | Catalog calls |
| ----------- | --------------- | ------------------: | --------------: | --------: | ------: | --------: | ------------: |
| Codex       | Web             |                  89 |              74 |        15 | 512.8 s |       285 |             0 |
| Codex       | Web and Buyfont |                 100 |              85 |        15 | 151.0 s |         0 |            11 |
| Claude Code | Web             |                  93 |              79 |        14 | 608.9 s |       361 |             0 |
| Claude Code | Web and Buyfont |                  96 |              83 |        13 | 138.3 s |        37 |            10 |

The [requests and scoring key](cases.mjs), [measurement script](run.mjs), [saved answers and timings](results.json) and [scorer](score.mjs) are public. Rescore the run without installing a dependency or signing in.

```sh
node benchmark/score.mjs
node benchmark/score.mjs --misses
```

## What changed

Each client could search public pages in both conditions. The second condition added one read-only MCP tool, `plan_fonts`. The client decided whether to use it. The tool returned seller links, metric fields and missing project facts from Buyfont's catalog. It could not access personal projects, create carts or pay. Both conditions used the same instructions.

The task reflects a common source of errors. For instance, [Type Du Nord](https://www.typedunord.com/fonts/stockinette) offers web tiers in monthly pageviews. [JTD's combined license](https://jtdtype.com/eula/DesktopWeb) uses monthly views and also asks about desktop computers. We scored only the primary web metric. We counted a domain and any of its subdomains as a match. Missing or ambiguous answers counted as misses.

Two of Claude Code's four misses with Buyfont identified the open fonts correctly and returned `fonts.google.com` instead of the requested `open` marker. Two reported views instead of pageviews for Type Du Nord. The same rules apply to both conditions. See the [coverage notes](../docs/coverage.md) for the seller sources and live checks behind the reference units.

## Limits

This is a single, in-catalog research run. The 85 commercial cases cover five requests per seller at 17 shops where the project already had cart or selection support. Another 15 are open families. Related products share licensing rules. Some names have more than one plausible seller or edition. The key uses the intended listing, so a different plausible answer may still miss. These are maintainer-selected examples, with no independent adjudication or estimate of performance on unknown fonts.

The test measures initial routing. It does not measure final license suitability, price accuracy, user experience, completed purchases or legal compliance. No customer account, cart, payment or license issuance was part of the benchmark. Checkout has [separate integration tests](../docs/sellers.md).

We used Codex CLI 0.180.0 with its default model and Claude Code 2.1.354 reporting `claude-opus-5-6`, both at low reasoning effort. The Codex event stream did not report a model identifier. Cases ran in ten fixed batches of ten per client per condition, in fresh working directories. We alternated condition order across successive batches. Timings are summed wall-clock durations including client startup, tool calls and network latency. Calls count observed tool invocations, not underlying requests. Compare conditions within each client. The web, models, caches and response times change.

The measured server was a development snapshot with 1,620 seller listings. The release adds entries and more guidance. Rerunning the script uses the current build. The included answers preserve the original measurement, including errors.

## Run it yourself

Running fresh measurements requires both signed-in CLIs and consumes their usual subscription or API allowances. Run from a checkout of this repository. Use a dedicated test environment with public data only. The harness gives the clients no shell tools. It retains only normalized answers, version and model labels, invocation counts and elapsed times under `.work/benchmark`. Existing batches are skipped. Move that folder aside for a new run.

```sh
npm ci
for i in 1 2 3 4 5 6 7 8 9 10; do
  if [ $((i % 2)) = 1 ]; then order="baseline buyfont"; else order="buyfont baseline"; fi
  for client in codex claude; do
    for condition in $order; do
      node benchmark/run.mjs "$client" "$condition" "$i" "$i"
    done
  done
done
node benchmark/score.mjs --local --misses
```

Run the loop in Bash. Pass a first and last batch of `1 1` to try a single group. `--local --save` writes a candidate data file to `.work/benchmark-results.json` for manual review. Never commit client transcripts, personal account information or the private Buyfont library.
