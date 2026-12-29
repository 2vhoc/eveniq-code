import { defineConfig } from 'tsdown';

import { rawTextPlugin } from '../../build/raw-text-plugin.mjs';

export default defineConfig({
  entry: ['./src/main.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  shims: true,
  dts: false,
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  plugins: [rawTextPlugin()],
  deps: {
    alwaysBundle: [/^(?!node:)/],
    onlyBundle: false,
  },
  define: {
    __EVENIQ_BUILT_IN_CATALOG__: 'undefined',
  },
});
