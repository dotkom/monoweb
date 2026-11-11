import type { DBHandle } from "@dotkomonline/db"
import { getLogger } from "@dotkomonline/logger"
import { getCurrentUTC } from "@dotkomonline/utils"
import { addMinutes, subMinutes } from "date-fns"
import type { ClaimedTask, Task, TaskId, TaskWrite } from "./task"
import { InvalidArgumentError } from "../../error"
import type { TaskDefinition } from "./task-definition"
import type { TaskRepository } from "./task-repository"

const TASK_TIMEOUT_MINUTES = 5

export type TaskOutcome = "COMPLETED" | "SKIPPED" | "FAILED" | "PENDING"

export type TaskService = {
  finishTask(handle: DBHandle, task: ClaimedTask, status: TaskOutcome): Promise<void>
  findById(handle: DBHandle, taskId: TaskId): Promise<Task | null>
  claimNextTask(handle: DBHandle): Promise<ClaimedTask | null>

  /**
   * This validates the payload against the task definition.
   *
   * @throws {InvalidArgumentError} If the payload does not match the expected schema for the task kind
   */
  parse<Data>(taskDefinition: TaskDefinition<Data>, payload: unknown): Data
}

export function getTaskService(taskRepository: TaskRepository): TaskService {
  const logger = getLogger("task-service")

  return {
    async finishTask(handle, task, status) {
      const now = getCurrentUTC()
      const update: Partial<TaskWrite> = { status, processedAt: now }

      // We clear the message and recipient addresses from the task once SQS accepts the batch.
      if (task.type === "SEND_NOTIFICATION_EMAIL" && status === "COMPLETED") {
        update.payload = {}
      }

      if (status === "PENDING") {
        update.processedAt = null
        update.scheduledAt = addMinutes(now, 1)
      }

      // While a task runs, processedAt is its start time. We check it so a late result can't overwrite a retry.
      await taskRepository.update(handle, task.id, update, "RUNNING", task.processedAt)
    },

    async findById(handle, taskId) {
      return await taskRepository.findById(handle, taskId)
    },

    async claimNextTask(handle) {
      const claimedAt = getCurrentUTC()
      const retryIfStartedBefore = subMinutes(claimedAt, TASK_TIMEOUT_MINUTES)

      return await taskRepository.claimNextTask(handle, claimedAt, retryIfStartedBefore)
    },

    parse(taskDefinition, payload) {
      const schema = taskDefinition.getSchema()
      const result = schema.safeParse(payload)

      if (!result.success) {
        logger.error("Failed to parse task payload for Task(Type=%s): %o", taskDefinition.type, result.error)
        // NOTE: We deliberately DO NOT include the actual parsing error in the thrown error, as it may contain private
        // or sensitive information depending on the task kind.
        throw new InvalidArgumentError(`Invalid payload for Task(Type=${taskDefinition.type})`)
      }

      return result.data
    },
  }
}
