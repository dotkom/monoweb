import { NOTIFICATION_TASKS, getNotificationTaskHandlers } from "./notification/notification-tasks"
import { KMS } from "@aws-sdk/client-kms"
import { S3Client } from "@aws-sdk/client-s3"
import { SESv2Client } from "@aws-sdk/client-sesv2"
import { SQSClient } from "@aws-sdk/client-sqs"
import { createPrisma } from "@dotkomonline/db"
import { admin, type admin_directory_v1 } from "@googleapis/admin"
import { ManagementClient } from "auth0"
import { JWT } from "googleapis-common"
import EventEmitter from "node:events"
import Stripe from "stripe"
import z from "zod"
import { type Configuration, isAmazonSesEmailFeatureEnabled, isGoogleWorkspaceFeatureEnabled } from "../configuration"
import { IllegalStateError } from "../error"
import { Auth0JwtService } from "../lib/auth0-jwt"
import { getArticleRepository } from "./article/article-repository"
import { getArticleService } from "./article/article-service"
import { getArticleTagLinkRepository } from "./article/article-tag-link-repository"
import { getArticleTagRepository } from "./article/article-tag-repository"
import { getAuditLogRepository } from "./audit-log/audit-log-repository"
import { getAuditLogService } from "./audit-log/audit-log-service"
import { getAuthorizationService } from "./authorization-service"
import { getCommitteeApplicationRepository } from "./committee-application/committee-application-repository"
import { matchCommitteeApplicationInterviews } from "./committee-application/matcher/committee-application-interview-matching"
import { getCommitteeApplicationService } from "./committee-application/committee-application-service"
import { getCompanyRepository } from "./company/company-repository"
import { getCompanyService } from "./company/company-service"
import { getContestRepository } from "./contest/contest-repository"
import { getContestService } from "./contest/contest-service"
import { getEmailService, getEmptyEmailService } from "./email/email-service"
import { getKmsEncryptionKeyProvider, getLocalEncryptionKeyProvider } from "./encryption/encryption-service"
import { getAttendancePaymentService } from "./event/attendance-payment-service"
import { getAttendanceRepository } from "./event/attendance-repository"
import { ATTENDANCE_TASKS, getAttendanceTaskHandlers } from "./event/attendance-tasks"
import { getAttendanceService } from "./event/attendance-service"
import { getEventRepository } from "./event/event-repository"
import { getEventService } from "./event/event-service"
import { getFadderukeRepository } from "./fadderuke/fadderuke-repository"
import { getFadderukeService } from "./fadderuke/fadderuke-service"
import { getFeedbackFormAnswerRepository } from "./feedback-form/feedback-form-answer-repository"
import { getFeedbackFormAnswerService } from "./feedback-form/feedback-form-answer-service"
import { getFeedbackFormRepository } from "./feedback-form/feedback-form-repository"
import { getFeedbackFormService } from "./feedback-form/feedback-form-service"
import { getFeideGroupsRepository } from "./feide/feide-groups-repository"
import { getGroupRepository } from "./group/group-repository"
import { getGroupService } from "./group/group-service"
import { getJobListingRepository } from "./job-listing/job-listing-repository"
import { getJobListingService } from "./job-listing/job-listing-service"
import { getMarkRepository } from "./mark/mark-repository"
import { getMarkService } from "./mark/mark-service"
import { getPersonalMarkRepository } from "./mark/personal-mark-repository"
import { getPersonalMarkService } from "./mark/personal-mark-service"
import { getNotificationRecipientQueryRepository } from "./notification/notification-recipient-query-repository"
import { getNotificationRecipientResolver } from "./notification/notification-recipient-resolver"
import { getNotificationRepository } from "./notification/notification-repository"
import { getNotificationService } from "./notification/notification-service"
import { getNotificationSettingsRepository } from "./notification/notification-settings-repository"
import { getNotificationSettingsService } from "./notification/notification-settings-service"
import { getOfflineRepository } from "./offline/offline-repository"
import { getOfflineService } from "./offline/offline-service"
import { PAYMENT_TASKS, getPaymentTaskHandlers } from "./payment/payment-tasks"
import { getPaymentRepository } from "./payment/payment-repository"
import { getPaymentLedgerService } from "./payment/payment-ledger-service"
import { getPaymentWorkflowService } from "./payment/payment-workflow-service"
import { getPaymentWebhookService } from "./payment/payment-webhook-service"
import { getSidequestRepository } from "./sidequest/sidequest-repository"
import { getSidequestService } from "./sidequest/sidequest-service"
import { getRecurringTaskRepository } from "./task/recurring-task-repository"
import { getRecurringTaskService } from "./task/recurring-task-service"
import { getLocalTaskDiscoveryService } from "./task/task-discovery-service"
import { getLocalTaskExecutor } from "./task/task-executor"
import { getTaskRepository } from "./task/task-repository"
import { getLocalTaskSchedulingService } from "./task/task-scheduling-service"
import { getTaskService } from "./task/task-service"
import { getMembershipService } from "./user/membership-service"
import { getUserMergingService } from "./user/user-merging-service"
import { getUserRepository } from "./user/user-repository"
import { getUserService } from "./user/user-service"
import { getWorkspaceService } from "./workspace-sync/workspace-service"

export type ServiceLayer = Awaited<ReturnType<typeof createServiceLayer>>

const WORKSPACE_SERVICE_ACCOUNT_SCOPES = [
  "https://www.googleapis.com/auth/admin.directory.group",
  "https://www.googleapis.com/auth/admin.directory.group.member",
  "https://www.googleapis.com/auth/admin.directory.user",
  "https://www.googleapis.com/auth/admin.directory.user.alias",
  "https://www.googleapis.com/auth/admin.directory.user.security",
]

const workspaceServiceAccountJsonSchema = z.object({
  auth_provider_x509_cert_url: z.url(),
  auth_uri: z.url(),
  client_email: z.email(),
  client_id: z.string().min(1),
  client_x509_cert_url: z.url(),
  private_key: z.string().min(1),
  private_key_id: z.string().min(1),
  project_id: z.string().min(1),
  token_uri: z.url(),
  type: z.literal("service_account"),
})

function getDirectory(configuration: Configuration): admin_directory_v1.Admin {
  if (!isGoogleWorkspaceFeatureEnabled(configuration)) {
    throw new IllegalStateError("Google Workspace integration is not enabled or missing configuration variables")
  }

  // Google Workspace Service Account is stored in base64 to not break due to newlines in content.
  const serviceAccountJson = JSON.parse(atob(configuration.googleWorkspace.serviceAccount))
  const result = workspaceServiceAccountJsonSchema.safeParse(serviceAccountJson)

  if (!result.success) {
    throw new IllegalStateError(`Google Workspace service account is malformed: ${result.error.message}`)
  }

  const jwtAuth = new JWT({
    email: result.data.client_email,
    key: result.data.private_key,
    scopes: WORKSPACE_SERVICE_ACCOUNT_SCOPES,
    subject: configuration.googleWorkspace.userAccountEmail,
  })

  return admin({ version: "directory_v1", auth: jwtAuth })
}

/** Build API clients for third-party services like S3, Auth0, and Stripe. */
export function createThirdPartyClients(configuration: Configuration) {
  const oauthAudiences = configuration.AUTH0_AUDIENCES.split(",")

  const rpcJwtService = new Auth0JwtService(configuration.AUTH0_ISSUER, oauthAudiences)
  // This is used to verify ID tokens issued to the web client during the link-identity flow. Their `aud` is the web
  // client_id (per OIDC), not the resource-server identifier, so a separate JwtService is required.
  const webJwtService = new Auth0JwtService(configuration.AUTH0_ISSUER, [configuration.AUTH0_WEB_CLIENT_ID])

  const s3Client = new S3Client({ region: configuration.AWS_REGION })
  const sesClient = new SESv2Client({ region: configuration.AWS_REGION })
  const sqsClient = new SQSClient({ region: configuration.AWS_REGION })
  const kms = new KMS({ region: configuration.AWS_REGION })

  const auth0Client = new ManagementClient({
    domain: configuration.AUTH0_MGMT_TENANT,
    clientId: configuration.AUTH0_CLIENT_ID,
    clientSecret: configuration.AUTH0_CLIENT_SECRET,
  })

  const webAuth0Client = new ManagementClient({
    domain: configuration.AUTH0_MGMT_TENANT,
    clientId: configuration.AUTH0_WEB_CLIENT_ID,
    clientSecret: configuration.AUTH0_WEB_CLIENT_SECRET,
  })

  const stripe = new Stripe(configuration.STRIPE_SECRET_KEY, {
    apiVersion: "2025-08-27.basil",
  })
  const prisma = createPrisma(configuration.DATABASE_URL)
  const workspaceDirectory = isGoogleWorkspaceFeatureEnabled(configuration) ? getDirectory(configuration) : null

  return {
    rpcJwtService,
    webJwtService,
    s3Client,
    sesClient,
    sqsClient,
    kms,
    auth0Client,
    webAuth0Client,
    stripe,
    prisma,
    workspaceDirectory,
  }
}

/**
 * Build the services for the application.
 *
 * In computer science terms this is building a dependency graph. The name comes from the fact that we are instantiating
 * several components (service, repository, etc.) that depend on each other, but form a directed acyclic graph (DAG).
 *
 * For ease of mocking and testing, the function does not construct third-party clients like the AWS S3 client or the
 * Auth0 Management client. Instead it takes a `clients` parameter that holds the clients. This allows us to mock them
 * in tests without having to mock the entire service layer.
 */
export async function createServiceLayer(
  clients: ReturnType<typeof createThirdPartyClients>,
  configuration: Configuration
) {
  const eventEmitter = new EventEmitter()
  const { kmsKeyArn, localRootKey } = configuration.encryption
  const encryptionKeyProvider =
    kmsKeyArn === null
      ? getLocalEncryptionKeyProvider(localRootKey)
      : getKmsEncryptionKeyProvider(clients.kms, kmsKeyArn)

  const taskRepository = getTaskRepository([
    ...Object.values(ATTENDANCE_TASKS),
    ...Object.values(PAYMENT_TASKS),
    ...Object.values(NOTIFICATION_TASKS),
  ])
  const taskService = getTaskService(taskRepository)
  const recurringTaskRepository = getRecurringTaskRepository()
  const recurringTaskService = getRecurringTaskService(recurringTaskRepository)
  const taskSchedulingService = getLocalTaskSchedulingService(taskRepository, taskService)
  const eventRepository = getEventRepository()
  const groupRepository = getGroupRepository()
  const jobListingRepository = getJobListingRepository()
  const companyRepository = getCompanyRepository()
  const userRepository = getUserRepository()
  const attendanceRepository = getAttendanceRepository()
  const paymentRepository = getPaymentRepository()
  const markRepository = getMarkRepository()
  const personalMarkRepository = getPersonalMarkRepository()
  const notificationRepository = getNotificationRepository()
  const notificationSettingsRepository = getNotificationSettingsRepository()
  const notificationRecipientQueryRepository = getNotificationRecipientQueryRepository()
  const offlineRepository = getOfflineRepository()
  const auditLogRepository = getAuditLogRepository()
  const articleRepository = getArticleRepository()
  const articleTagRepository = getArticleTagRepository()
  const articleTagLinkRepository = getArticleTagLinkRepository()
  const feideGroupsRepository = getFeideGroupsRepository()
  const feedbackFormRepository = getFeedbackFormRepository()
  const feedbackFormAnswerRepository = getFeedbackFormAnswerRepository()
  const contestRepository = getContestRepository()
  const fadderukeRepository = getFadderukeRepository()
  const committeeApplicationRepository = getCommitteeApplicationRepository(encryptionKeyProvider)

  const membershipService = getMembershipService()
  const emailService = isAmazonSesEmailFeatureEnabled(configuration)
    ? getEmailService(clients.sesClient, clients.sqsClient, configuration)
    : getEmptyEmailService()
  const userService = getUserService(
    userRepository,
    feideGroupsRepository,
    clients.auth0Client,
    membershipService,
    clients.s3Client,
    configuration.AWS_S3_BUCKET,
    emailService,
    configuration.WEB_PUBLIC_ORIGIN
  )
  const groupService = getGroupService(
    groupRepository,
    userService,
    emailService,
    clients.s3Client,
    configuration.AWS_S3_BUCKET,
    configuration.WEB_PUBLIC_ORIGIN
  )
  const jobListingService = getJobListingService(jobListingRepository)
  const markService = getMarkService(markRepository)
  const personalMarkService = getPersonalMarkService(personalMarkRepository, markService, userService, emailService)
  const paymentLedgerService = getPaymentLedgerService(
    paymentRepository,
    userRepository,
    clients.stripe,
    taskSchedulingService
  )
  const attendancePaymentService = getAttendancePaymentService(paymentRepository, paymentLedgerService)
  const paymentWebhookService = getPaymentWebhookService(clients.stripe, configuration.STRIPE_WEBHOOK_SECRET)
  const auditLogService = getAuditLogService(auditLogRepository)
  const eventService = getEventService(
    eventRepository,
    userService,
    emailService,
    clients.s3Client,
    configuration.AWS_S3_BUCKET,
    configuration.AWS_CLOUDFRONT_URL,
    configuration.WEB_PUBLIC_ORIGIN
  )
  const feedbackFormService = getFeedbackFormService(
    feedbackFormRepository,
    feedbackFormAnswerRepository,
    taskSchedulingService,
    eventService,
    attendanceRepository
  )
  const feedbackFormAnswerService = getFeedbackFormAnswerService(feedbackFormAnswerRepository, feedbackFormService)
  const taskDiscoveryService = getLocalTaskDiscoveryService(clients.prisma, taskService, recurringTaskService)
  const offlineService = getOfflineService(offlineRepository, clients.s3Client, configuration.AWS_S3_BUCKET)
  const articleService = getArticleService(
    articleRepository,
    articleTagRepository,
    articleTagLinkRepository,
    clients.s3Client,
    configuration.AWS_S3_BUCKET
  )
  const notificationSettingsService = getNotificationSettingsService(notificationSettingsRepository)
  const notificationRecipientResolver = getNotificationRecipientResolver(
    notificationRecipientQueryRepository,
    notificationSettingsService
  )
  const notificationService = getNotificationService(
    notificationRepository,
    notificationRecipientResolver,
    {
      eventService,
      articleService,
      groupService,
      userService,
      offlineService,
      jobListingService,
    },
    eventEmitter,
    taskSchedulingService,
    configuration.WEB_PUBLIC_ORIGIN
  )
  const attendanceService = getAttendanceService(
    eventEmitter,
    attendanceRepository,
    taskSchedulingService,
    userService,
    markService,
    personalMarkService,
    attendancePaymentService,
    eventService,
    feedbackFormService,
    feedbackFormAnswerService,
    configuration,
    emailService,
    notificationService
  )
  const paymentWorkflowService = getPaymentWorkflowService(paymentLedgerService, async (handle, payment) => {
    if (payment.attendeeId !== null) {
      await attendanceService.syncAttendeePayment(handle, payment.attendeeId)
    }
  })
  const companyService = getCompanyService(companyRepository, clients.s3Client, configuration.AWS_S3_BUCKET)
  const contestService = getContestService(contestRepository)
  const fadderukeService = getFadderukeService(fadderukeRepository)
  const committeeApplicationService = getCommitteeApplicationService(
    committeeApplicationRepository,
    userRepository,
    groupRepository,
    matchCommitteeApplicationInterviews,
    emailService,
    configuration.WEB_PUBLIC_ORIGIN
  )
  const userMergeService = getUserMergingService(
    userService,
    userRepository,
    groupRepository,
    paymentRepository,
    attendanceRepository,
    attendanceService,
    committeeApplicationService,
    clients.auth0Client,
    clients.webAuth0Client
  )

  const sidequestRepository = getSidequestRepository()
  const sidequestService = getSidequestService(
    sidequestRepository,
    groupService,
    clients.s3Client,
    configuration.AWS_S3_BUCKET,
    notificationService,
    taskSchedulingService,
    configuration
  )

  const taskExecutor = getLocalTaskExecutor(
    taskService,
    recurringTaskService,
    taskDiscoveryService,
    taskSchedulingService,
    {
      ...getAttendanceTaskHandlers(attendanceService),
      ...getPaymentTaskHandlers(attendanceService, paymentWorkflowService),
      ...getNotificationTaskHandlers(emailService),
    },
    configuration
  )

  const workspaceService =
    isGoogleWorkspaceFeatureEnabled(configuration) && clients.workspaceDirectory !== null
      ? getWorkspaceService(clients.workspaceDirectory, userService, groupService, emailService, configuration)
      : null

  const authorizationService = getAuthorizationService()

  return {
    eventEmitter,
    emailService,
    encryptionKeyProvider,
    userService,
    userMergeService,
    eventService,
    groupService,
    companyService,
    markService,
    personalMarkService,
    jobListingService,
    offlineService,
    articleService,
    auditLogService,
    attendanceService,
    taskService,
    taskExecutor,
    taskSchedulingService,
    feedbackFormService,
    feedbackFormAnswerService,
    authorizationService,
    paymentWebhookService,
    paymentLedgerService,
    paymentWorkflowService,
    contestService,
    fadderukeService,
    committeeApplicationService,
    notificationService,
    notificationSettingsService,
    recurringTaskService,
    workspaceService,
    sidequestService,

    rpcJwtService: clients.rpcJwtService,
    webJwtService: clients.webJwtService,
    executeTransaction: clients.prisma.$transaction.bind(clients.prisma),
    // Do not use this directly, it is here for repl/script purposes only
    prisma: clients.prisma,
    // Expose configuration for modules that need direct access (e.g., RIF Google Sheets integration)
    configuration,
  }
}
