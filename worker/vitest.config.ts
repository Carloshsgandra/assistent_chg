import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['test/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // Os testes de API compartilham um único servidor local; rodar em série evita disputa no limite de login.
    fileParallelism: false,
  },
});
