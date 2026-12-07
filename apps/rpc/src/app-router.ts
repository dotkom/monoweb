import { articleRouter } from "./modules/article/article-router"
import { auditLogRouter } from "./modules/audit-log/audit-log-router"
import { companyRouter } from "./modules/company/company-router"
import { committeeApplicationRouter } from "./modules/committee-application/committee-application-router"
import { contestRouter } from "./modules/contest/contest-router"
import { eventRouter } from "./modules/event/event-router"
import { fadderukeRouter } from "./modules/fadderuke/fadderuke-router"
import { groupRouter } from "./modules/group/group-router"
import { invoicificationRouter } from "./modules/invoicification/invoicification-router"
import { jobListingRouter } from "./modules/job-listing/job-listing-router"
import { markRouter } from "./modules/mark/mark-router"
import { personalMarkRouter } from "./modules/mark/personal-mark-router"
import { mazemapRouter } from "./modules/mazemap/mazemap-router"
import { notificationRouter } from "./modules/notification/notification-router"
import { offlineRouter } from "./modules/offline/offline-router"
import { rifRouter } from "./modules/rif/rif-router"
import { sidequestRouter } from "./modules/sidequest/sidequest-router"
import { userRouter } from "./modules/user/user-router"
import { workspaceRouter } from "./modules/workspace-sync/workspace-router"
import { kioskRouter } from "./modules/kiosk/kiosk-router"
import { t } from "./trpc"

export const appRouter = t.router({
  group: groupRouter,
  event: eventRouter,
  sidequest: sidequestRouter,
  user: userRouter,
  company: companyRouter,
  committeeApplication: committeeApplicationRouter,
  contest: contestRouter,
  fadderuke: fadderukeRouter,
  mark: markRouter,
  personalMark: personalMarkRouter,
  mazemap: mazemapRouter,
  notification: notificationRouter,
  jobListing: jobListingRouter,
  offline: offlineRouter,
  article: articleRouter,
  auditLog: auditLogRouter,
  workspace: workspaceRouter,
  invoicification: invoicificationRouter,
  rif: rifRouter,
  kiosk: kioskRouter,
})

export type AppRouter = typeof appRouter
