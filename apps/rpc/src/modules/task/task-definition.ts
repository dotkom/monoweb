import type { DBClient } from "@dotkomonline/db"
import type { z } from "zod"
import type { TaskType } from "./task"
import type { TaskService } from "./task-service"

export interface TaskDefinition<Data = unknown, Type extends TaskType = TaskType> {
  type: Type
  getSchema(): z.ZodType<Data>
  isHighPriority?: boolean
  canRestart?: boolean
  canRetry?: boolean
  isTransientError?(error: unknown): boolean
}

export type InferTaskData<Definition extends TaskDefinition> = z.output<ReturnType<Definition["getSchema"]>>

export function createTaskDefinition<Data, const Type extends TaskType>(
  definition: TaskDefinition<Data, Type>
): TaskDefinition<Data, Type> {
  return definition
}

export interface TaskHandler<Type extends TaskType = TaskType> {
  definition: TaskDefinition<unknown, Type>
  execute(client: DBClient, taskService: TaskService, payload: unknown): Promise<void>
}

export type TaskHandlers<Definitions> = {
  [Type in keyof Definitions & TaskType]: TaskHandler<Type>
}

export function createTaskHandler<Data, Type extends TaskType>(
  definition: TaskDefinition<Data, Type>,
  execute: (client: DBClient, data: Data) => Promise<void>
): TaskHandler<Type> {
  return {
    definition,
    async execute(client, taskService, payload) {
      const data = taskService.parse(definition, payload)

      await execute(client, data)
    },
  }
}
