# Scheduling Tasks

Monoweb has support for scheduling tasks onto a task queue that is processed asynchronously. This allows us to schedule
code to run in the future, such as sending transactional email, merging attendance pools, or other background tasks.

## Adding a new task kind

1. Add the new type to the `TaskType` enum in `packages/db/prisma/schema.prisma` and create a migration.
2. Define the task in the module that owns it. See `apps/rpc/src/modules/event/attendance-tasks.ts` for examples.
   The worker and scheduler use the same Zod schema to validate the payload. You can use `z.object({})` for an empty payload.
   Make the work safe to repeat where possible. Another worker can reclaim any task that has been running for five minutes.
3. Use `createTaskHandler` to pass the database client and parsed payload to the service method.
   The method starts a transaction around the changes that must succeed together. If a failure warrants another
   attempt, catch it outside the transaction and throw `new RetryableTaskError(error)`. Throw `TaskSkippedError`
   if the task no longer applies. Other errors, including invalid payloads, fail the task.
4. If this is the first task in a module, register its definitions with `getTaskRepository` and its handlers with
   `getLocalTaskExecutor` in `apps/rpc/src/modules/core.ts`. The worker only claims registered task types.
5. Schedule the task with `taskSchedulingService.scheduleAt` in the caller's transaction.
