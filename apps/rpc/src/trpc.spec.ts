import { SpanStatusCode } from "@opentelemetry/api"
import { TRPCError } from "@trpc/server"
import { fetchRequestHandler } from "@trpc/server/adapters/fetch"
import { errors, jwtVerify } from "jose"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ForbiddenError, InternalServerError, UnauthorizedError } from "./error"
import { Auth0JwtService } from "./lib/auth0-jwt"
import type { ServiceLayer } from "./modules/core"
import { notificationRouter } from "./modules/notification/notification-router"
import { createTrpcContext, procedure, t } from "./trpc"

vi.mock("jose", async (importOriginal) => ({
  ...(await importOriginal<typeof import("jose")>()),
  jwtVerify: vi.fn(),
}))

const telemetry = vi.hoisted(() => ({
  warn: vi.fn(),
  error: vi.fn(),
  captureException: vi.fn(),
  span: {
    setAttribute: vi.fn(),
    setStatus: vi.fn(),
    recordException: vi.fn(),
    end: vi.fn(),
    spanContext: () => ({ traceId: "trace-id" }),
  },
}))

vi.mock("@dotkomonline/logger", () => ({
  EXPORT_SPAN_ON_ERROR_ATTRIBUTE: "app.trace.export_on_error",
  getLogger: () => telemetry,
}))

vi.mock("@sentry/node", () => ({ captureException: telemetry.captureException }))

vi.mock("@opentelemetry/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@opentelemetry/api")>()
  return {
    ...actual,
    trace: {
      ...actual.trace,
      getTracer: () => ({
        startActiveSpan: (_name: string, _options: unknown, fn: (span: typeof telemetry.span) => unknown) =>
          fn(telemetry.span),
      }),
    },
  }
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe("tRPC error reporting", () => {
  it.each([
    { error: new errors.JWTExpired("expired", {}, "exp"), code: "UNAUTHORIZED" },
    { error: new errors.JWSSignatureVerificationFailed(), code: "UNAUTHORIZED" },
    { error: new errors.JWKSTimeout(), code: "INTERNAL_SERVER_ERROR" },
  ])("sends $code in the subscription stream for $error.code", async ({ error, code }) => {
    const jwtService = new Auth0JwtService("https://issuer.example", ["rpc"])
    vi.mocked(jwtVerify).mockRejectedValueOnce(error)

    const response = await fetchRequestHandler({
      endpoint: "/api/trpc",
      req: new Request("https://rpc.example/api/trpc/onNewNotification"),
      router: notificationRouter,
      createContext: async () => {
        await jwtService.verify("test-token")

        return createTrpcContext(null, {} as ServiceLayer, "web")
      },
    })
    const frames = await response.text()

    expect(response.status).toBe(200)
    expect(frames).toContain("event: serialized-error")
    expect(frames).toContain(`"code":"${code}"`)
  })

  it("rejects anonymous unread-count requests before accessing notifications", async () => {
    const countUnreadForUser = vi.fn()
    const context = await createTrpcContext(
      null,
      { notificationService: { countUnreadForUser } } as unknown as ServiceLayer,
      "web"
    )

    await expect(notificationRouter.createCaller(context).getMyUnreadCount()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    })
    expect(countUnreadForUser).not.toHaveBeenCalled()
    expect(telemetry.warn).toHaveBeenCalledWith(
      expect.any(String),
      "<anonymous>",
      "getMyUnreadCount",
      "query",
      expect.any(String),
      "UNAUTHORIZED"
    )
    expect(telemetry.error).not.toHaveBeenCalled()
    expect(telemetry.captureException).not.toHaveBeenCalled()
    expect(telemetry.span.recordException).not.toHaveBeenCalled()
    expect(telemetry.span.setStatus).not.toHaveBeenCalled()
  })

  it.each([
    { error: new UnauthorizedError("Missing credentials"), code: "UNAUTHORIZED" },
    { error: new ForbiddenError("Access denied"), code: "FORBIDDEN" },
    { error: new TRPCError({ code: "UNAUTHORIZED" }), code: "UNAUTHORIZED" },
    { error: new TRPCError({ code: "FORBIDDEN" }), code: "FORBIDDEN" },
  ])("reports $code as a client rejection", async ({ error, code }) => {
    const router = t.router({
      fail: procedure.query(() => {
        throw error
      }),
    })
    const context = await createTrpcContext(null, {} as ServiceLayer, "web")

    await expect(router.createCaller(context).fail()).rejects.toMatchObject({ code })
    expect(telemetry.warn).toHaveBeenCalledWith(
      expect.any(String),
      "<anonymous>",
      "fail",
      "query",
      expect.any(String),
      code
    )
    expect(telemetry.error).not.toHaveBeenCalled()
    expect(telemetry.captureException).not.toHaveBeenCalled()
    expect(telemetry.span.recordException).not.toHaveBeenCalled()
    expect(telemetry.span.setStatus).not.toHaveBeenCalled()
  })

  it.each([
    new InternalServerError("Database unavailable"),
    new Error("Unexpected failure"),
  ])("keeps server failures in error logs, traces, and Sentry", async (error) => {
    const router = t.router({
      fail: procedure.query(() => {
        throw error
      }),
    })
    const context = await createTrpcContext(null, {} as ServiceLayer, "web")

    await expect(router.createCaller(context).fail()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" })
    expect(telemetry.warn).not.toHaveBeenCalled()
    expect(telemetry.error).toHaveBeenCalledWith(
      expect.any(String),
      "<anonymous>",
      "fail",
      "query",
      expect.any(String),
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR", cause: error })
    )
    expect(telemetry.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR", cause: error })
    )
    expect(telemetry.span.recordException).toHaveBeenCalledWith(
      expect.objectContaining({ code: "INTERNAL_SERVER_ERROR", cause: error })
    )
    expect(telemetry.span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR })
  })
})
