import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    pool: 'forks',
    poolOptions: {
      forks: {
        // GitHub Actions 免费机器核数有限，限制并发 worker 为 2，避免 CPU 打满导致 Vitest 主进程 onTaskUpdate RPC 超时。
        maxForks: process.env.CI ? 2 : undefined,
      },
    },
  },
});
