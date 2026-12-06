import * as Sentry from "@sentry/nextjs"

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getLogger, getResource, startOpenTelemetry } = await import("@dotkomonline/logger")
    const logger = getLogger("monoweb-web/instrumentation")
    const resource = getResource("monoweb-web")
    startOpenTelemetry(resource)
    logger.info("OpenTelemetry registered for server-side Next.js")

    if (process.env.SENTRY_DSN !== undefined) {
      logger.info("Initializing Sentry for server-side Next.js...")
      Sentry.init({
        dsn: process.env.SENTRY_DSN,
        // SENTRY_RELEASE and DOPPLER_ENVIRONMENT are embedded into the Dockerfile
        release: process.env.SENTRY_RELEASE,
        environment: process.env.DOPPLER_ENVIRONMENT,
        tracesSampleRate: 1,
        sendDefaultPii: false,
        debug: false,
        skipOpenTelemetrySetup: true,
      })
    }
  }
}

export const onRequestError: typeof Sentry.captureRequestError = async (error, request, errorContext) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    console.error(error)
  } else {
    const { getLogger } = await import("@dotkomonline/logger")
    getLogger("monoweb-web/instrumentation").error("Unhandled Next.js request error: %o", error)
  }

  Sentry.captureRequestError(error, request, errorContext)
}
