// Runs the real local CLIs against synthetic buyer prompts with public names only.
// Uses existing CLI sign-ins. Passing API keys or copying account files is unnecessary.
import { spawn, execFileSync } from 'node:child_process';
import { writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { cases, promptFor, units } from './cases.mjs';

const [client, condition, from = '1', through = '10'] = process.argv.slice(2);
if (
  !['codex', 'claude'].includes(client) ||
  !['baseline', 'buyfont'].includes(condition) ||
  ![from, through].every((v) => /^([1-9]|10)$/.test(v)) ||
  Number(from) > Number(through)
) {
  throw new Error(
    'Use node benchmark/run.mjs codex|claude baseline|buyfont [first batch] [last batch]',
  );
}
const out = resolve('.work/benchmark');
const cli = resolve(process.env.BUYFONT_BENCH_CLI ?? 'dist/cli.js');
const version = execFileSync(client, ['--version'], { encoding: 'utf8' }).trim();
const withTool = condition === 'buyfont';
const env = Object.fromEntries(
  ['HOME', 'PATH', 'USER', 'TMPDIR', 'LANG', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR'].flatMap((k) =>
    process.env[k] ? [[k, process.env[k]]] : [],
  ),
);
const config = { command: process.execPath, args: [cli, 'mcp', '--catalog-only'] };
const tool = 'mcp__buyfont__plan_fonts';
const web = 'WebSearch,WebFetch';
function command(prompt) {
  if (client === 'claude')
    return [
      '--print',
      '--strict-mcp-config',
      '--no-session-persistence',
      '--disable-slash-commands',
      '--setting-sources',
      '',
      '--permission-mode',
      'dontAsk',
      '--tools',
      web,
      '--allowedTools',
      web + (withTool ? ',' + tool : ''),
      '--output-format',
      'stream-json',
      '--verbose',
      '--effort',
      'low',
      ...(withTool ? ['--mcp-config', JSON.stringify({ mcpServers: { buyfont: config } })] : []),
      '--',
      prompt,
    ];
  return [
    'exec',
    '--skip-git-repo-check',
    '--ephemeral',
    '--sandbox',
    'read-only',
    '--no-subagents',
    '--ignore-user-config',
    '--disable',
    'apps',
    '--disable',
    'plugins',
    '--disable',
    'hooks',
    '--disable',
    'shell_tool',
    '--disable',
    'unified_exec',
    '--json',
    '-c',
    'web_search="live"',
    '-c',
    'model_reasoning_effort="low"',
    ...(withTool
      ? [
          '-c',
          'mcp_servers.buyfont.command=' + JSON.stringify(config.command),
          '-c',
          'mcp_servers.buyfont.args=' + JSON.stringify(config.args),
        ]
      : []),
    prompt,
  ];
}
async function evaluate(rows) {
  const cwd = await mkdtemp(join(tmpdir(), 'buyfont-eval-'));
  const start = Date.now();
  try {
    const child = spawn(client, command(promptFor(rows)), {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 300000,
    });
    const tools = [];
    let model, answer, error;
    let buffer = '';
    child.stderr.resume();
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        if (client === 'claude') {
          if (event.type === 'system' && event.subtype === 'init') model = event.model;
          if (event.type === 'assistant') {
            for (const part of event.message.content ?? [])
              if (part.type === 'tool_use') tools.push(part.name);
          }
          if (event.type === 'result') {
            if (event.is_error) error = event.subtype;
            else answer = event.result;
          }
        } else {
          if (event.type === 'item.completed') {
            const { item } = event;
            if (item.type === 'agent_message') answer = item.text;
            if (item.type === 'web_search') tools.push('WebSearch');
            if (item.type === 'mcp_tool_call') tools.push(item.tool);
          }
          if (event.type === 'turn.failed') error = 'turn_failed';
        }
      }
    });
    const code = await new Promise((res, rej) => {
      child.on('error', rej);
      child.on('close', res);
    });
    if (code !== 0 || error || !answer)
      throw new Error(
        'No usable response. Check client sign-in, connectivity and subscription limits. ' +
          JSON.stringify({ code, error }),
      );
    // Retain only the fixed fields needed for scoring. Never persist client logs or raw chats.
    const block = answer.match(/\{\s*"rows"\s*:\s*\[[\s\S]*?\]\s*\}/)?.[0];
    const predictions = block ? JSON.parse(block).rows : [];
    if (!predictions.length) throw new Error('Client returned no scoreable rows.');
    const answers = rows.map(({ id }) => {
      const results = predictions.filter((p) => p?.id === id);
      const row = results.length === 1 ? results[0] : {};
      const domain = String(row.domain)
        .toLowerCase()
        .trim()
        .replace(/^https?:\/\//, '')
        .split('/')[0]
        .replace(/^www\./, '');
      return {
        id,
        domain: /^([a-z0-9.-]{1,90})$/.test(domain) ? domain : 'unknown',
        metric: units.includes(row.metric) ? row.metric : 'unknown',
      };
    });
    return {
      client,
      condition,
      version,
      model,
      seconds: Math.round((Date.now() - start) / 100) / 10,
      catalogCalls: tools.filter((n) => n === tool || n === 'plan_fonts').length,
      webCalls: tools.filter((n) => /^Web(Search|Fetch)$/.test(n)).length,
      answers,
    };
  } finally {
    await rm(cwd, { force: true, recursive: true });
  }
}
await mkdir(out, { recursive: true });
for (let batch = +from; batch <= +through; batch++) {
  const file = join(out, [client, condition, batch].join('-') + '.json');
  if (existsSync(file)) {
    console.log('Already measured', client, condition, batch);
    continue;
  }
  const rows = cases.slice((batch - 1) * 10, batch * 10);
  const result = await evaluate(rows);
  await writeFile(file, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  const { answers, ...info } = result;
  console.log({ batch, ...info, answered: answers.filter((r) => r.metric !== 'unknown').length });
}
