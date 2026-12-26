import type { DBClient } from "@dotkomonline/db"
import { getLogger } from "@dotkomonline/logger"
import { getCurrentUTC } from "@dotkomonline/utils"
import { SpanStatusCode, trace } from "@opentelemetry/api"
import { captureException } from "@sentry/node"
import type { Configuration } from "../../configuration"
import { IllegalStateError, RetryableTaskError, TaskSkippedError } from "../../error"
import type { RecurringTaskService } from "./recurring-task-service"
import type { ClaimedTask, TaskType } from "./task"
import type { TaskHandler } from "./task-definition"
import type { TaskDiscoveryService } from "./task-discovery-service"
import type { TaskSchedulingService } from "./task-scheduling-service"
import type { TaskOutcome, TaskService } from "./task-service"

export interface TaskExecutor {
  startWorker(client: DBClient, signal: AbortSignal): void
}

export function getLocalTaskExecutor(
  taskService: TaskService,
  recurringTaskService: RecurringTaskService,
  taskDiscoveryService: TaskDiscoveryService,
  taskSchedulingService: TaskSchedulingService,
  handlers: Partial<Record<TaskType, TaskHandler>>,
  configuration: Configuration
): TaskExecutor {
  const logger = getLogger("task-executor")
  const tracer = trace.getTracer("@dotkomonline/rpc/task-executor")
  logger.warn("TaskExecutor started with local (postgres) backend")

  function getHandler(type: TaskType) {
    const handler = handlers[type]

    if (handler === undefined) {
      throw new IllegalStateError(`No handler for Task(Type=${type})`)
    }

    return handler
  }

  async function processTask(client: DBClient, task: ClaimedTask) {
    await tracer.startActiveSpan(`TaskExecutor/${task.type}`, { root: true }, async (span) => {
      span.setAttribute("rpc.service", "@dotkomonline/rpc")
      span.setAttribute("rpc.system", "trpc")

      try {
        const handler = getHandler(task.type)
        let status: TaskOutcome = "COMPLETED"

        try {
          await handler.execute(client, taskService, task.payload)
        } catch (error) {
          if (error instanceof TaskSkippedError) {
            status = "SKIPPED"
            logger.warn("Job with ID=%s skipped: %o", task.id, error)
          } else {
            status = error instanceof RetryableTaskError ? "PENDING" : "FAILED"
            logger.error("Job with ID=%s failed: %o", task.id, error)
            span.setStatus({ code: SpanStatusCode.ERROR })

            if (error instanceof Error) {
              span.recordException(error)
              captureException(error)
            }
          }
        }

        await taskService.finishTask(client, task, status)

        if (status === "COMPLETED" || status === "SKIPPED") {
          span.setStatus({ code: SpanStatusCode.OK })
        }
      } finally {
        span.end()
      }
    })
  }

  async function drainTasks(client: DBClient, signal: AbortSignal) {
    while (!signal.aborted) {
      const task = await taskDiscoveryService.claimNextTask()

      if (task === null) {
        return
      }

      await processTask(client, task)
    }
  }

  // Each poller has at most one operation in flight. Once idle, it waits before reading the database again.
  function startPolling(signal: AbortSignal, operation: () => Promise<void>) {
    if (signal.aborted) {
      return
    }

    async function poll() {
      try {
        await operation()
      } catch (error) {
        logger.error("Task worker poll failed: %o", error)
      } finally {
        if (!signal.aborted) {
          timer = setTimeout(() => poll(), configuration.tasks.workerInterval)
        }
      }
    }

    let timer = setTimeout(() => poll(), configuration.tasks.workerInterval)
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true })
  }

  async function scheduleRecurringTasks(client: DBClient) {
    await tracer.startActiveSpan("TaskExecutor/DiscoverTasks", { root: true }, async (span) => {
      try {
        logger.debug("TaskExecutor discovering and scheduling recurring tasks")
        const recurringTasks = await taskDiscoveryService.querySchedulableRecurringTasks()
        const now = getCurrentUTC()

        for (const recurringTask of recurringTasks) {
          const handler = handlers[recurringTask.type]

          if (handler === undefined) {
            continue
          }

          const { definition } = handler

          logger.debug(`TaskExecutor scheduling task ${definition.type} from recurring task ${recurringTask.id}`)
          await taskSchedulingService.scheduleAt(client, definition, recurringTask.payload, now, recurringTask.id)
          await recurringTaskService.scheduleNextRun(client, recurringTask.id, now)
        }
      } finally {
        span.end()
      }
    })
  }

  return {
    startWorker(client, signal) {
      startPolling(signal, () => drainTasks(client, signal))
      startPolling(signal, () => scheduleRecurringTasks(client))
    },
  }
}
