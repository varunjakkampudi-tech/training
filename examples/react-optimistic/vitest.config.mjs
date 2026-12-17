import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./rtl-test-setup.mjs'],
    restoreMocks: true,
  },
});
