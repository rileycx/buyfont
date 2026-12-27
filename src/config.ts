import { fileURLToPath } from 'node:url';

export function mcpConfig() {
  const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
  return { mcpServers: { buyfont: { command: process.execPath, args: [cli, 'mcp'] } } };
}
