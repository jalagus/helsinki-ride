import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Relative links, so the built site also works in a subfolder (GitHub Pages).
  base: './',
  // Bluetooth permissions and localStorage belong to the origin, so never drift to another port.
  server: { port: 5173, strictPort: true },
  test: { globals: true, include: ['__tests__/**/*.test.ts'] },
});
