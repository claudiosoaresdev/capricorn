import { defineConfig, devices } from '@playwright/test'

const isCI = Boolean(process.env.CI)

/**
 * Config base de e2e. Cada app informa a porta e o comando que sobe o próprio
 * servidor; `dependencies` sobe antes os serviços de que ele depende (ex.: API).
 *
 * @param {{
 *   port: number,
 *   command: string,
 *   testDir?: string,
 *   dependencies?: Array<{ command: string, url: string, cwd?: string, env?: Record<string, string> }>,
 * }} options
 */
export function createPlaywrightConfig({
  port,
  command,
  testDir = './e2e',
  dependencies = [],
}) {
  const baseURL = `http://localhost:${port}`

  return defineConfig({
    testDir,
    fullyParallel: true,
    forbidOnly: isCI,
    retries: isCI ? 2 : 0,
    workers: isCI ? 1 : undefined,
    reporter: isCI ? 'github' : 'list',
    use: {
      baseURL,
      trace: 'on-first-retry',
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
    webServer: [
      ...dependencies.map((dependency) => ({
        ...dependency,
        reuseExistingServer: !isCI,
        timeout: 120_000,
      })),
      {
        command,
        url: baseURL,
        reuseExistingServer: !isCI,
        timeout: 120_000,
      },
    ],
  })
}

export default createPlaywrightConfig
