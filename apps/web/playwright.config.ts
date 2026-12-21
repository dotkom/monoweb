import { defineConfig } from "@playwright/test"
import { ACCESS_TOKEN_SECRET, RPC_ORIGIN, SESSION_SECRET, WEB_ORIGIN } from "./e2e/environment"

const AUTH_ENVIRONMENT = {
  AUTH0_ISSUER: "https://auth.example.com/",
  AUTH0_AUDIENCES: RPC_ORIGIN,
  AUTH0_CLIENT_ID: "test-client",
  AUTH0_CLIENT_SECRET: ACCESS_TOKEN_SECRET,
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  timeout: 120_000,
  use: {
    baseURL: WEB_ORIGIN,
    timezoneId: "Europe/Oslo",
    actionTimeout: 15_000,
  },
  webServer: [
    {
      command: "node --import tsx e2e/server.ts",
      cwd: "../rpc",
      url: RPC_ORIGIN,
      timeout: 120_000,
      env: {
        ...AUTH_ENVIRONMENT,
        AUTH0_WEB_CLIENT_ID: "test-client",
        AUTH0_WEB_CLIENT_SECRET: "test-secret",
        AUTH0_MGMT_TENANT: "auth.example.com",
        WEB_PUBLIC_ORIGIN: WEB_ORIGIN,
        TEST_DATABASE_NAME: "committee_browser",
        STRIPE_SECRET_KEY: "test-stripe",
        TURNSTILE_SECRET_KEY: "test-turnstile",
        AWS_S3_BUCKET: "test-bucket",
        UNSAFE_DISABLE_AUTHORIZATION: "false",
      },
    },
    {
      command: "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3100",
      url: `${WEB_ORIGIN}/favicon.ico`,
      timeout: 120_000,
      env: {
        ...AUTH_ENVIRONMENT,
        AUTH_SECRET: SESSION_SECRET,
        SIGNING_KEY: "test-signing-key",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "test-turnstile",
        NEXT_PUBLIC_ORIGIN: WEB_ORIGIN,
        RPC_HOST: RPC_ORIGIN,
        NEXT_PUBLIC_RPC_HOST: RPC_ORIGIN,
      },
    },
  ],
})
