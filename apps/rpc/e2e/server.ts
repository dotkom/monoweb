import { randomBytes } from "node:crypto"
import { prepareTestDatabase } from "@dotkomonline/db/test-harness"
import fastifyCors from "@fastify/cors"
import { type FastifyTRPCPluginOptions, fastifyTRPCPlugin } from "@trpc/server/adapters/fastify"
import { addDays, subDays } from "date-fns"
import fastify from "fastify"
import { jwtVerify } from "jose"
import { type AppRouter, appRouter } from "../src/app-router"
import { createConfiguration } from "../src/configuration"
import { createServiceLayer, createThirdPartyClients } from "../src/modules/core"
import { createTrpcContext } from "../src/trpc"

const GROUPS = ["Dotkom", "Fagkom", "Bedkom", "Appkom", "Backlog"]

process.env.DATABASE_URL = await prepareTestDatabase()
const configuration = createConfiguration()
const testConfiguration = {
  ...configuration,
  encryption: {
    kmsKeyArn: null,
    localRootKey: randomBytes(32).toString("base64"),
  },
}
const clients = createThirdPartyClients(testConfiguration)
const services = await createServiceLayer(clients, testConfiguration)
const { prisma, committeeApplicationService } = services

await prisma.user.createMany({
  data: [
    {
      id: "applicant",
      username: "applicant",
    },
    {
      id: "other-applicant",
      username: "other-applicant",
    },
    {
      id: "organizer",
      username: "organizer",
    },
  ],
})

await prisma.group.createMany({
  data: GROUPS.map((name) => ({
    slug: name.toLowerCase(),
    abbreviation: name,
    name,
    description: name,
    type: "COMMITTEE" as const,
  })),
})

const today = new Date()
const interviewDay = addDays(today, 4)

await prisma.groupMembership.createMany({
  data: GROUPS.map((name) => ({
    groupId: name.toLowerCase(),
    userId: "organizer",
    start: today,
  })),
})

await committeeApplicationService.createPeriod(
  prisma,
  {
    applicationPeriod: {
      name: "Komitéopptak",
      isDraft: false,
      isAcceptingApplications: true,
      applicationsOpenAt: subDays(today, 1),
      applicationsCloseAt: addDays(today, 1),
      interviewsStartDate: interviewDay,
      interviewsEndDate: interviewDay,
      interviewsStartTime: "09:00",
      interviewsEndTime: "17:00",
    },
    groups: GROUPS.map((name) => ({
      groupId: name.toLowerCase(),
      type: name === "Backlog" ? "ADDITIVE" : "EXCLUSIVE",
      interviewDuration: "MINUTES_30",
      representativeIds: ["organizer"],
    })),
  },
  "organizer"
)

const server = fastify({
  routerOptions: {
    maxParamLength: 5000,
  },
})
await server.register(fastifyCors, {
  origin: configuration.WEB_PUBLIC_ORIGIN,
  credentials: true,
})

// This server accepts locally signed test identities. The application still runs its usual authorization checks.
await server.register(fastifyTRPCPlugin, {
  prefix: "/api/trpc",
  trpcOptions: {
    router: appRouter,
    async createContext({ req: request }) {
      const authorization = request.headers.authorization

      if (authorization === undefined) {
        return createTrpcContext(null, services, "web")
      }

      const token = authorization.slice("Bearer ".length)
      const { payload } = await jwtVerify(token, Buffer.from(configuration.AUTH0_CLIENT_SECRET))

      if (payload.sub === undefined) {
        throw new Error("The test access token needs a subject")
      }

      const affiliations = await services.authorizationService.getGroupAffiliations(prisma, payload.sub)

      const principal = {
        subject: payload.sub,
        affiliations,
        scopes: new Set<string>(),
      }

      return createTrpcContext(principal, services, "web")
    },
  } satisfies FastifyTRPCPluginOptions<AppRouter>["trpcOptions"],
})

server.get("/", () => "ready")
await server.listen({ host: "127.0.0.1", port: 4545 })
