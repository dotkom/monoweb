import { randomBytes } from "node:crypto"
import type { KMS } from "@aws-sdk/client-kms"
import type { S3Client } from "@aws-sdk/client-s3"
import type { SESv2Client } from "@aws-sdk/client-sesv2"
import type { SQSClient } from "@aws-sdk/client-sqs"
import type { DBClient } from "@dotkomonline/db"
import { getPrismaClientForTest } from "@dotkomonline/db/test-harness"
import { faker } from "@faker-js/faker"
import type { ManagementClient } from "auth0"
import type Stripe from "stripe"
import { afterAll, beforeEach } from "vitest"
import { type DeepMockProxy, mockDeep } from "vitest-mock-extended"
import type { Configuration } from "./src/configuration"
import type { Auth0JwtService } from "./src/lib/auth0-jwt"
import { createServiceLayer } from "./src/modules/core"

export const TEST_ENCRYPTION_ROOT_KEY = randomBytes(32).toString("base64")

faker.seed(69)

async function createServiceLayerForTesting() {
  s3Client = mockDeep<S3Client>()
  sesClient = mockDeep<SESv2Client>()
  sqsClient = mockDeep<SQSClient>()
  auth0Client = mockDeep<ManagementClient>()
  stripe = mockDeep<Stripe>()
  configuration = mockDeep<Configuration>({
    AWS_S3_BUCKET: "no.online.ntnu.mock-bucket",
    AWS_CLOUDFRONT_URL: "https://fake-mock-cdn.online.ntnu.no",
    AWS_REGION: "eu-north-1",
    encryption: {
      kmsKeyArn: null,
      localRootKey: TEST_ENCRYPTION_ROOT_KEY,
    },
    ALLOWED_ORIGINS: "",
    STRIPE_SECRET_KEY: "fake-key",
    WEB_PUBLIC_ORIGIN: "https://online.ntnu.no",
    googleWorkspace: {
      domain: "online.ntnu.no",
      serviceAccount: null,
      userAccountEmail: null,
    },
    email: {
      awsSesRegion: "eu-north-1",
      awsSqsQueueUrl: null,
      awsSqsWorkerInterval: 1000,
    },
    tasks: {
      workerInterval: 1000,
    },
  })

  return await createServiceLayer(
    {
      prisma: dbClient,
      kms: mockDeep<KMS>(),
      s3Client,
      sqsClient,
      sesClient,
      auth0Client,
      webAuth0Client: mockDeep<ManagementClient>(),
      rpcJwtService: mockDeep<Auth0JwtService>(),
      webJwtService: mockDeep<Auth0JwtService>(),
      stripe,
      workspaceDirectory: null,
    },
    configuration
  )
}

export let configuration: DeepMockProxy<Configuration>
export let stripe: DeepMockProxy<Stripe>
export let s3Client: DeepMockProxy<S3Client>
export let sesClient: DeepMockProxy<SESv2Client>
export let sqsClient: DeepMockProxy<SQSClient>
export let auth0Client: DeepMockProxy<ManagementClient>
export let dbClient: DBClient
export let core: Awaited<ReturnType<typeof createServiceLayerForTesting>>

afterAll(async () => {
  if (dbClient !== undefined) {
    await dbClient.$disconnect()
  }
})

beforeEach(async () => {
  dbClient = await getPrismaClientForTest()
  core = await createServiceLayerForTesting()
})
