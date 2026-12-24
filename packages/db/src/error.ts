// https://www.prisma.io/docs/orm/v6/reference/error-reference#error-codes

const PRISMA_POOL_TIMEOUT_ERROR = "P2024"
const PRISMA_TRANSACTION_ERROR = "P2028"
const PRISMA_WRITE_CONFLICT_ERROR = "P2034"

/**
 * A transient error is a temporary failure (like a network timeout) that is likely to succeed if you try the same
 * action again.
 */
export const PRISMA_TRANSIENT_ERRORS = new Set([
  PRISMA_POOL_TIMEOUT_ERROR,
  PRISMA_TRANSACTION_ERROR,
  PRISMA_WRITE_CONFLICT_ERROR,
])
