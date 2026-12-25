import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores(['dist']),
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  { files: ['tools/**/*.mjs'], languageOptions: { globals: Object.fromEntries(['console', 'process', 'fetch', 'WebSocket', 'Buffer', 'URL', 'setTimeout', 'window', 'document', 'localStorage'].map((k) => [k, 'readonly'])) } },
]);
