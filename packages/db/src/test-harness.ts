import { spawn } from "node:child_process"
import os from "node:os"
import { PostgreSqlContainer } from "@testcontainers/postgresql"
import { createPrisma } from "./index"

const PACKAGE_ROOT = `${import.meta.dirname}/..`
const SCHEMA_FILE_PATH = `${PACKAGE_ROOT}/prisma/schema.prisma`
const PRISMA_BIN_PATH = `${PACKAGE_ROOT}/node_modules/.bin/prisma`

const POSTGRES_IMAGE = "postgres:16-alpine"
const DB_USERNAME = "owuser"
const DB_PASSWORD = "owpassword"
// Separate concurrent test runs can select distinct databases and reusable containers.
const DB_NAME = process.env.TEST_DATABASE_NAME ?? "test"

async function getTestContainerDatabase() {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE)
    .withUsername(DB_USERNAME)
    .withPassword(DB_PASSWORD)
    .withDatabase(DB_NAME)
    .withReuse()
    .start()

  return `postgresql://${DB_USERNAME}:${DB_PASSWORD}@${container.getHost()}:${container.getFirstMappedPort()}/${DB_NAME}`
}

function migrateTestDatabase(dbUrl: string) {
  return new Promise<void>((resolve, reject) => {
    const isWindows = os.platform() === "win32"

    const proc = spawn(PRISMA_BIN_PATH, ["migrate", "reset", "--force", "--schema", SCHEMA_FILE_PATH], {
      cwd: PACKAGE_ROOT,
      env: {
        DATABASE_URL: dbUrl,
        NODE_ENV: "development",
      },
      shell: isWindows,
    })
    // Only inherit stderr as stdout will be bloated by Prisma migration output
    proc.stderr.on("data", (data) => {
      console.error(data.toString())
    })

    proc.on("exit", (code) => {
      if (code === 0) {
        resolve()
      } else {
        reject(`Test database migration failed with code ${code}`)
      }
    })
  })
}

export async function prepareTestDatabase() {
  const databaseUrl = await getTestContainerDatabase()
  await migrateTestDatabase(databaseUrl)

  return databaseUrl
}

export async function getPrismaClientForTest() {
  return createPrisma(await prepareTestDatabase())
}
