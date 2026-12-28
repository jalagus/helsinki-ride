import { execFileSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { reportServer } from './tools/reportServer.ts';

/** The commit this is made from, so that a report says which game it is about. */
const version = () => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return 'unknown'; } };

export default defineConfig({
  plugins: [react(), reportServer()],
  define: { __VERSION__: JSON.stringify(version()) },
  // Relative links, so the built site also works in a subfolder (GitHub Pages).
  base: './',
  // Bluetooth permissions and localStorage belong to the origin, so never drift to another port.
  server: { port: 5173, strictPort: true },
  // The longest tests ride a whole map: 10 to 20 s on the laptop, several times that on GitHub's machines.
  test: { globals: true, include: ['__tests__/**/*.test.ts'], testTimeout: process.env.CI ? 240_000 : 30_000 },
});
