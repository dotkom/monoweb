import type { TZDate } from "@date-fns/tz"
import type { DBHandle, Prisma } from "@dotkomonline/db"
import { getLogger } from "@dotkomonline/logger"
import type { RecurringTaskId, Task, TaskId } from "./task"
import type { InferTaskData, TaskDefinition } from "./task-definition"
import type { TaskRepository } from "./task-repository"
import type { TaskService } from "./task-service"

export interface TaskSchedulingService {
  /**
   * This schedules a task with a payload that matches its definition.
   */
  scheduleAt<Definition extends TaskDefinition>(
    handle: DBHandle,
    kind: Definition,
    data: InferTaskData<Definition>,
    executeAt: TZDate,
    recurringTaskId?: RecurringTaskId
  ): Promise<TaskId>
  /**
   * This cancels the task if it is still pending.
   */
  cancel(handle: DBHandle, id: TaskId): Promise<void>

  findLatestBy<Definition extends TaskDefinition>(
    handle: DBHandle,
    task: Definition,
    key: keyof InferTaskData<Definition> & string,
    value: string
  ): Promise<Task | null>
}

export function getLocalTaskSchedulingService(
  taskRepository: TaskRepository,
  taskService: TaskService
): TaskSchedulingService {
  const logger = getLogger("task-scheduling-service/local-backend")
  logger.warn("TaskSchedulingService started with local (postgres) backend")

  return {
    async scheduleAt(handle, task, data, executeAt, recurringTaskId) {
      logger.info("Scheduling task of TaskKind=%s with data: %o", task, data)
      const payload = taskService.parse(task, data) as Prisma.JsonValue

      const scheduledTask = await taskRepository.create(handle, task.type, {
        payload,
        processedAt: null,
        scheduledAt: executeAt,
        status: "PENDING",
        recurringTaskId: recurringTaskId ?? null,
      })

      return scheduledTask.id
    },

    async cancel(handle, id) {
      logger.info("Cancelling task with id: %s", id)
      const task = await taskRepository.findById(handle, id)

      if (task?.status !== "PENDING") {
        return
      }

      await taskRepository.update(handle, task.id, { status: "CANCELED" }, task.status)
    },

    async findLatestBy(handle, task, key, value) {
      return taskRepository.findLatestBy(handle, task.type, key, value)
    },
  }
}
