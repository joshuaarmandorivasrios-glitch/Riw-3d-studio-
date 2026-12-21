import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    launchOptions: {
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
    },
  },
  projects: [
    { name: 'android-size-chromium', use: { ...devices['Pixel 7'], viewport: { width: 412, height: 915 } } },
  ],
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'npm run mcp',
      url: 'http://127.0.0.1:8787/health',
      env: {
        RIW_MCP_HOST: '127.0.0.1',
        RIW_MCP_PORT: '8787',
        RIW_MCP_TOKEN: 'riw-playwright-integration-token-2026-12-20',
      },
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
})
