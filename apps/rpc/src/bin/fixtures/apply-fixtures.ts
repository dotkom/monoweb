import { createPrisma } from "@dotkomonline/db"
import { getArticleFixtures, getArticleTagFixtures, getArticleTagLinkFixtures } from "@dotkomonline/db/fixtures/article"
import { getAttendanceFixtures } from "@dotkomonline/db/fixtures/attendance"
import { getPoolFixtures } from "@dotkomonline/db/fixtures/attendance-pool"
import { getAttendeeFixtures } from "@dotkomonline/db/fixtures/attendee"
import { getCompanyFixtures } from "@dotkomonline/db/fixtures/company"
import { getCommitteeApplicationFixtures } from "@dotkomonline/db/fixtures/committee-application"
import {
  fixtureContestId,
  getContestFixture,
  getContestTeamFixtures,
  getContestTeamMemberIds,
} from "@dotkomonline/db/fixtures/contest"
import { getDeregisterReasonFixtures } from "@dotkomonline/db/fixtures/deregister-reason"
import { eventId, getEventFixtures } from "@dotkomonline/db/fixtures/event"
import { getEventCompanyFixtures } from "@dotkomonline/db/fixtures/event-company"
import { getEventHostingGroupFixtures } from "@dotkomonline/db/fixtures/event-hosting-group"
import { getFadderukeFixture } from "@dotkomonline/db/fixtures/fadderuke"
import { getFeedbackFormFixture } from "@dotkomonline/db/fixtures/feedback-form"
import { getFeedbackFormAnswerFixtures } from "@dotkomonline/db/fixtures/feedback-form-answers"
import { getGroupFixtures, getGroupRoleFixtures } from "@dotkomonline/db/fixtures/group"
import { getGroupMembershipFixtures } from "@dotkomonline/db/fixtures/group-membership"
import { getGroupMembershipRoleFixtures } from "@dotkomonline/db/fixtures/group-membership-role"
import { getJobListingFixtures, getJobListingLocationFixtures } from "@dotkomonline/db/fixtures/job-listing"
import { getMarkFixtures, getMarkGroupFixtures } from "@dotkomonline/db/fixtures/mark"
import { getMembershipFixtures } from "@dotkomonline/db/fixtures/membership"
import { getNotificationFixtures } from "@dotkomonline/db/fixtures/notification"
import { getNotificationPermissionsFixtures } from "@dotkomonline/db/fixtures/notification-permissions"
import { getOfflineFixtures } from "@dotkomonline/db/fixtures/offline"
import { getPersonalMarkFixtures } from "@dotkomonline/db/fixtures/personal-mark"
import { getPrivacyPermissionsFixtures } from "@dotkomonline/db/fixtures/privacy-permissions"
import {
  getSidequestFixtures,
  getSidequestRegistrationFixtures,
  getSidequestRequestFixtures,
} from "@dotkomonline/db/fixtures/sidequest"
import { getUserFixtures } from "@dotkomonline/db/fixtures/user"
import {
  EXCEPTIONALLY_DISTINGUISHED_FLAG_NAME,
  getUserFlagLinkFixtures,
} from "@dotkomonline/db/fixtures/user-flag-link"
import { getLocalEncryptionRootKey } from "../../configuration"
import { getCommitteeApplicationRepository } from "../../modules/committee-application/committee-application-repository"
import { getLocalEncryptionKeyProvider } from "../../modules/encryption/encryption-service"
import { writeApplicationFixtures } from "./write-application-fixtures"

if (process.env.DATABASE_URL === undefined) {
  throw new Error("Missing database url")
}

if (process.env.DATABASE_URL.includes("prod")) {
  throw new Error("Tried adding fixtures to a production database")
}

const db = createPrisma(process.env.DATABASE_URL)

// The ordering of things is *somewhat* important here, as some things depend on others.

for (const user of getUserFixtures()) {
  await db.user.upsert({
    where: { username: user.username },
    create: user,
    update: {},
  })
}

for (const membership of getMembershipFixtures()) {
  await db.membership.upsert({
    where: { id: membership.id },
    create: membership,
    update: {},
  })
}

for (const permission of getPrivacyPermissionsFixtures()) {
  const row = await db.privacyPermissions.upsert({
    where: { userId: permission.userId },
    create: permission,
    update: {},
  })
  await db.user.update({
    where: { id: permission.userId },
    data: { privacyPermissionsId: row.id },
  })
}

for (const permission of getNotificationPermissionsFixtures()) {
  const row = await db.notificationPermissions.upsert({
    where: { userId: permission.userId },
    create: permission,
    update: {},
  })
  await db.user.update({
    where: { id: permission.userId },
    data: { notificationPermissionsId: row.id },
  })
}

const exceptionallyDistinguishedFlag = await db.userFlag.findUniqueOrThrow({
  where: { name: EXCEPTIONALLY_DISTINGUISHED_FLAG_NAME },
})

for (const userFlagLink of getUserFlagLinkFixtures(exceptionallyDistinguishedFlag.id)) {
  await db.userFlagLink.upsert({
    where: { id: userFlagLink.id },
    create: userFlagLink,
    update: {},
  })
}

for (const company of getCompanyFixtures()) {
  await db.company.upsert({
    where: { slug: company.slug },
    create: company,
    update: {},
  })
}

const groupInput = getGroupFixtures()
for (const group of groupInput) {
  await db.group.upsert({
    where: { slug: group.slug },
    create: group,
    update: {},
  })

  for (const role of getGroupRoleFixtures(group)) {
    await db.groupRole.upsert({
      where: {
        groupId_name: {
          groupId: role.groupId,
          name: role.name,
        },
      },
      create: role,
      update: {},
    })
  }
}

const committeeApplicationFixtures = getCommitteeApplicationFixtures(getUserFixtures())
await db.$transaction(async (transaction) => {
  const keyProvider = getLocalEncryptionKeyProvider(getLocalEncryptionRootKey())
  const repository = getCommitteeApplicationRepository(keyProvider)
  const existingApplicationPeriod = await repository.findPeriodById(
    transaction,
    committeeApplicationFixtures.applicationPeriod.id
  )

  if (existingApplicationPeriod === null) {
    await writeApplicationFixtures(transaction, repository, committeeApplicationFixtures)
  }
})

const groupRoleIds = new Map(
  (await db.groupRole.findMany({ select: { id: true, groupId: true, type: true } })).map(
    (role) => [`${role.groupId}:${role.type}`, role.id] as const
  )
)

for (const groupMembership of getGroupMembershipFixtures()) {
  await db.groupMembership.upsert({
    where: { id: groupMembership.id },
    create: groupMembership,
    update: {},
  })
}

await db.groupMembershipRole.createMany({
  data: getGroupMembershipRoleFixtures(groupRoleIds),
  skipDuplicates: true,
})

for (const sidequest of getSidequestFixtures()) {
  await db.sidequest.upsert({
    where: {
      id: sidequest.id,
    },
    create: sidequest,
    update: {},
  })
}

const userIds = getUserFixtures().map((user) => user.id)

for (const request of getSidequestRequestFixtures(userIds)) {
  await db.sidequestRequest.upsert({
    where: {
      sidequestId: request.sidequestId,
    },
    create: request,
    update: {},
  })
}

for (const registration of getSidequestRegistrationFixtures(userIds)) {
  await db.sidequestRegistration.upsert({
    where: {
      userId_sidequestId: {
        userId: registration.userId,
        sidequestId: registration.sidequestId,
      },
    },
    create: registration,
    update: {},
  })
}

for (const attendance of getAttendanceFixtures()) {
  await db.attendance.upsert({
    where: { id: attendance.id },
    create: attendance,
    update: {},
  })
}

for (const event of getEventFixtures()) {
  await db.event.upsert({
    where: { id: event.id },
    create: event,
    update: {},
  })
}

await db.eventCompany.createMany({
  data: getEventCompanyFixtures(),
  skipDuplicates: true,
})

for (const pool of getPoolFixtures()) {
  await db.attendancePool.upsert({
    where: { id: pool.id },
    create: pool,
    update: {},
  })
}

for (const attendee of getAttendeeFixtures()) {
  await db.attendee.upsert({
    where: {
      attendee_unique: {
        attendanceId: attendee.attendanceId,
        userId: attendee.userId,
      },
    },
    create: attendee,
    update: {},
  })
}

await db.eventHostingGroup.createMany({
  data: getEventHostingGroupFixtures(),
  skipDuplicates: true,
})

const feedbackFormFixture = getFeedbackFormFixture()
const feedbackForm = await db.feedbackForm.upsert({
  where: {
    eventId: feedbackFormFixture.eventId,
  },
  create: feedbackFormFixture,
  update: {},
})

if (feedbackForm.id === feedbackFormFixture.id) {
  for (const feedbackFormAnswer of getFeedbackFormAnswerFixtures()) {
    await db.feedbackFormAnswer.upsert({
      where: {
        attendeeId: feedbackFormAnswer.attendeeId,
      },
      create: feedbackFormAnswer,
      update: {},
    })
  }
}

for (const mark of getMarkFixtures()) {
  await db.mark.upsert({
    where: { id: mark.id },
    create: mark,
    update: {},
  })
}

await db.markGroup.createMany({
  data: getMarkGroupFixtures(),
  skipDuplicates: true,
})

await db.personalMark.createMany({
  data: getPersonalMarkFixtures(),
  skipDuplicates: true,
})

for (const jobListing of getJobListingFixtures()) {
  await db.jobListing.upsert({
    where: { id: jobListing.id },
    create: jobListing,
    update: {},
  })
}

await db.jobListingLocation.createMany({
  data: getJobListingLocationFixtures(),
  skipDuplicates: true,
})

await db.articleTag.createMany({
  data: getArticleTagFixtures(),
  skipDuplicates: true,
})

for (const article of getArticleFixtures()) {
  await db.article.upsert({
    where: { slug: article.slug },
    create: article,
    update: {},
  })
}

await db.articleTagLink.createMany({
  data: getArticleTagLinkFixtures(),
  skipDuplicates: true,
})

await db.contest.upsert({
  where: { id: fixtureContestId.fadderuke },
  create: getContestFixture(),
  update: {},
})

const contestTeamFixtures = getContestTeamFixtures()
for (const { contestant } of contestTeamFixtures) {
  await db.contestant.upsert({
    where: { id: contestant.id },
    create: contestant,
    update: {},
  })
}

for (const { team } of contestTeamFixtures) {
  await db.contestTeam.upsert({
    where: { id: team.id },
    create: {
      id: team.id,
      name: team.name,
      contestantId: team.contestantId,
      members: {
        connect: getContestTeamMemberIds(team.memberUserKeys).map((memberUserId) => ({ id: memberUserId })),
      },
    },
    update: {},
  })
}

await db.contest.update({
  where: { id: fixtureContestId.fadderuke },
  data: { winnerContestantId: contestTeamFixtures[0].contestant.id },
})

await db.event.update({
  where: { id: eventId("fadderuke") },
  data: { contestId: fixtureContestId.fadderuke },
})

const fadderukeYear = getFadderukeFixture().year
await db.fadderuke.upsert({
  where: { year: fadderukeYear },
  create: getFadderukeFixture(),
  update: {},
})

for (const deregisterReason of getDeregisterReasonFixtures()) {
  await db.deregisterReason.upsert({
    where: { id: deregisterReason.id },
    create: deregisterReason,
    update: {},
  })
}

for (const notification of getNotificationFixtures()) {
  await db.notification.upsert({
    where: { id: notification.id },
    create: notification,
    update: {},
  })
}

for (const offline of getOfflineFixtures()) {
  await db.offline.upsert({
    where: { id: offline.id },
    create: offline,
    update: {},
  })
}
