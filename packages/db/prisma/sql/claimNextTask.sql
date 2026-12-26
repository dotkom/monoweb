-- @param {DateTime} $1:claimedAt
-- @param {DateTime} $2:retryIfStartedBefore
-- @param $3:supportedTypes
-- @param $4:retriableTypes
-- @param $5:priorityTypes

WITH next_task AS (
  SELECT id
  FROM task
  WHERE type = ANY($3::task_type[])
    AND (
      (status = 'PENDING' AND scheduled_at <= $1)
      OR (status = 'RUNNING' AND processed_at <= $2 AND type = ANY($4::task_type[]))
    )
  ORDER BY
    type = ANY($5::task_type[]) DESC,
    scheduled_at,
    id
  LIMIT 1
  FOR UPDATE SKIP LOCKED
)
UPDATE task
SET status = 'RUNNING', processed_at = $1
FROM next_task
WHERE task.id = next_task.id
RETURNING
  task.id,
  task.type,
  task.status,
  task.payload,
  task.created_at AS "createdAt",
  task.scheduled_at AS "scheduledAt",
  task.processed_at AS "processedAt",
  task.recurring_task_id AS "recurringTaskId";
