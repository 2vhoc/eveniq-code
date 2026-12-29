import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'eveniq-auth',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
  },
});
