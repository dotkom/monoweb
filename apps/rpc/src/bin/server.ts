import "../instrumentation"
import { getLogger } from "@dotkomonline/logger"
import { HTTP_REQUEST_SOURCE_HEADER, readHttpRequestSourceFromHeaders } from "@dotkomonline/utils"
import fastifyCors from "@fastify/cors"
import { captureException } from "@sentry/node"
import { type FastifyTRPCPluginOptions, fastifyTRPCPlugin } from "@trpc/server/adapters/fastify"
import type { CreateFastifyContextOptions } from "@trpc/server/adapters/fastify"
import fastify from "fastify"
import rawBody from "fastify-raw-body"
import { type AppRouter, appRouter } from "../app-router"
import { identifyCallerIAMIdentity } from "../aws"
import { createConfiguration, isAuthorizationUnsafelyDisabled, isDevelopmentEnvironment } from "../configuration"
import { registerObservabilityProbeRoutes } from "../http-routes/observability-probe"
import { registerStripeWebhookRoutes } from "../http-routes/stripe"
import { createServiceLayer, createThirdPartyClients } from "../modules/core"
import { createTrpcContext } from "../trpc"
import { ADMIN_AFFILIATIONS } from "../modules/authorization-service"
import { GroupRoleTypeEnum } from "../modules/group/group"

const ADMIN_AFFILIATIONS_MAP = new Map(
  ADMIN_AFFILIATIONS.map((groupId) => [groupId, new Set([GroupRoleTypeEnum.LEADER])])
)

const logger = getLogger("rpc")

// You can disable the entire authorization system with UNSAFE_DISABLE_AUTHORIZATION. This checks ensures this is NOT
// disabled in production-like environments.
//
// The implementation happens in trpc.ts#addAuthorizationGuard and createFastifyContext in this file.
if (isAuthorizationUnsafelyDisabled) {
  logger.warn("Authorization framework will be disabled due to `UNSAFE_DISABLE_AUTHORIZATION` flag being set.")
  if (!isDevelopmentEnvironment) {
    logger.error("Application has been configured to disable authorization in non-local development context.")
    process.exit(1)
  }
}

const configuration = createConfiguration()

const allowedOrigins = configuration.ALLOWED_ORIGINS.split(",")

const controller = new AbortController()
const dependencies = createThirdPartyClients(configuration)
const serviceLayer = await createServiceLayer(dependencies, configuration)

// Start background workers of different kinds. These are synchronous functions that queue internal timers, and thus
// do not need to be awaited.
//
// NOTE: The provided AbortSignal is the controller that determines when the background workers stop listening for new
// work to do.
serviceLayer.taskExecutor.startWorker(dependencies.prisma, controller.signal)
serviceLayer.emailService.startWorker(controller.signal)

process.on("SIGTERM", () => controller.abort())
process.on("beforeExit", () => controller.abort())
process.on("exit", () => controller.abort())

controller.signal.addEventListener("abort", () => {
  logger.info("Abort signal received in process... Terminating dependent services...")
})

export async function createFastifyContext({ req }: CreateFastifyContextOptions) {
  const requestSource = readHttpRequestSourceFromHeaders(req.headers)
  const bearer = req.headers.authorization
  if (bearer !== undefined) {
    const token = bearer.substring("Bearer ".length)
    const principal = await dependencies.rpcJwtService.verify(token)
    const subject = principal.payload.sub
    if (subject === undefined) {
      return createTrpcContext(null, serviceLayer, requestSource)
    }

    const scopes = new Set<string>()
    const scopeClaim = principal.payload.scope

    if (typeof scopeClaim === "string") {
      for (const scope of scopeClaim.split(" ")) {
        if (scope !== "") {
          scopes.add(scope)
        }
      }
    }

    // User routes `isStaff` (~isCommitteeMember) and `isAdmin` rely on the editor roles set here to determine admin or staff
    // status. Therefore, if `isAuthorizationUnsafelyDisabled === true`, we assign their principal admin permissions
    // regardless of their actual roles, in addition to disabling all authorization checks further downstream (see
    // comment atop this file). This ternary serves no greater purpose than overriding permissions for the two routes.
    const affiliations = isAuthorizationUnsafelyDisabled
      ? ADMIN_AFFILIATIONS_MAP
      : await serviceLayer.authorizationService.getGroupAffiliations(serviceLayer.prisma, subject)

    return createTrpcContext(
      {
        subject,
        affiliations,
        scopes,
      },
      serviceLayer,
      requestSource
    )
  }

  return createTrpcContext(null, serviceLayer, requestSource)
}

const server = fastify({
  routerOptions: {
    maxParamLength: 5000,
  },
})
await server.register(rawBody, {
  field: "rawBody",
  global: false,
  encoding: "utf8",
  runFirst: true,
  routes: [],
  jsonContentTypes: [],
})
server.setErrorHandler((error) => {
  logger.error(error)
  console.error(error)
  captureException(error)
})
server.register(fastifyCors, {
  origin: allowedOrigins,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "Cache-Control",
    "X-Requested-With",
    "X-CSRF-Token",
    HTTP_REQUEST_SOURCE_HEADER,
    "Origin",
    "traceparent",
    "tracestate",
  ],
  credentials: true,
})

server.register(fastifyTRPCPlugin, {
  prefix: "/api/trpc",
  trpcOptions: {
    router: appRouter,
    createContext: createFastifyContext,
  } satisfies FastifyTRPCPluginOptions<AppRouter>["trpcOptions"],
})

registerObservabilityProbeRoutes(server)
registerStripeWebhookRoutes(server, serviceLayer)

await identifyCallerIAMIdentity(configuration)

server.addHook("onRequest", async (request, reply) => {
  if (request.method === "OPTIONS") {
    return
  }

  if (!request.url.includes("notification.onNewNotification")) {
    return
  }

  const authorization = request.headers.authorization
  if (
    typeof authorization === "string" &&
    authorization.startsWith("Bearer ") &&
    authorization.length > "Bearer ".length
  ) {
    return
  }

  reply.code(401).type("text/plain").send("Unauthorized")
  return reply
})

// In development, forward Stripe test events with `pnpm stripe:listen`.
if (configuration.STRIPE_WEBHOOK_IDENTIFIER !== "dev" && configuration.STRIPE_WEBHOOK_HOST !== null) {
  await serviceLayer.paymentWebhookService.registerWebhook(
    `${configuration.STRIPE_WEBHOOK_HOST}/webhook/stripe`,
    configuration.STRIPE_WEBHOOK_IDENTIFIER
  )
}

await server.listen({ port: 4444, host: "0.0.0.0" })

logger.info("Started RPC server on http://0.0.0.0:4444")
