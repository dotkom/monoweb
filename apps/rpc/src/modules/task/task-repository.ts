import type { DBHandle, TaskStatus } from "@dotkomonline/db"
import { Prisma, sql } from "@dotkomonline/db"
import {
  type ClaimedTask,
  ClaimedTaskSchema,
  type Task,
  type TaskId,
  TaskSchema,
  type TaskType,
  type TaskWrite,
} from "./task"
import { parseOrReport } from "../../invariant"
import type { TaskDefinition } from "./task-definition"

export interface TaskRepository {
  create(handle: DBHandle, type: TaskType, data: TaskWrite): Promise<Task>
  createMany(handle: DBHandle, type: TaskType, data: TaskWrite[]): Promise<void>
  update(
    handle: DBHandle,
    taskId: TaskId,
    data: Partial<TaskWrite>,
    oldState?: TaskStatus,
    processedAt?: Date | null
  ): Promise<Task | null>
  delete(handle: DBHandle, taskId: TaskId): Promise<void>
  findById(handle: DBHandle, taskId: TaskId): Promise<Task | null>
  findMany(handle: DBHandle): Promise<Task[]>

  claimNextTask(handle: DBHandle, claimedAt: Date, retryIfStartedBefore: Date): Promise<ClaimedTask | null>

  findLatestBy(handle: DBHandle, type: TaskType, key: string, value: string): Promise<Task | null>
}

export function getTaskRepository(definitions: TaskDefinition[]): TaskRepository {
  const supportedTypes = definitions.map((task) => task.type)
  const priorityTypes = definitions.filter((task) => task.isHighPriority === true).map((task) => task.type)

  return {
    async create(handle, type, data) {
      const payload = data.payload ?? undefined
      const task = await handle.task.create({
        data: {
          ...data,
          payload,
          type,
        },
      })

      return parseOrReport(TaskSchema, task)
    },

    async createMany(handle, type, data) {
      const scheduledTasks = data.map((task) => ({
        ...task,
        payload: task.payload ?? undefined,
        type,
      }))

      await handle.task.createMany({
        data: scheduledTasks,
      })
    },

    async update(handle, taskId, data, oldStatus, processedAt) {
      try {
        const task = await handle.task.update({
          where: {
            id: taskId,
            status: oldStatus,
            processedAt,
          },
          data: {
            ...data,
            payload: data.payload ?? undefined,
          },
        })

        return parseOrReport(TaskSchema, task)
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError) {
          // "An operation failed because it depends on one or more records that were required but not found. {cause}"
          if (e.code === "P2025") {
            return null
          }
        }
        throw e
      }
    },

    async delete(handle, taskId) {
      await handle.task.delete({
        where: {
          id: taskId,
        },
      })
    },

    async findById(handle, taskId) {
      const task = await handle.task.findUnique({
        where: {
          id: taskId,
        },
      })

      return parseOrReport(TaskSchema.nullable(), task)
    },

    async findMany(handle) {
      const tasks = await handle.task.findMany()

      return parseOrReport(TaskSchema.array(), tasks)
    },

    async claimNextTask(handle, claimedAt, retryIfStartedBefore) {
      // We use SQL because Prisma 7.8 doesn't support FOR UPDATE SKIP LOCKED in its query API.
      const [task] = await handle.$queryRawTyped(
        sql.claimNextTask(claimedAt, retryIfStartedBefore, supportedTypes, priorityTypes)
      )

      return parseOrReport(ClaimedTaskSchema.nullable(), task ?? null)
    },

    async findLatestBy(handle, type, key, value) {
      const task = await handle.task.findFirst({
        where: {
          type,
          payload: {
            path: [key],
            equals: value,
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      })

      return parseOrReport(TaskSchema.nullable(), task)
    },
  }
}
