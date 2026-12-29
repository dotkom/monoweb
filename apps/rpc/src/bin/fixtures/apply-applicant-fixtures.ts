import { createPrisma, type DBHandle } from "@dotkomonline/db"
import {
  APPLICANT_FIXTURE_EMAIL_DOMAIN,
  APPLICANT_FIXTURE_GROUP_SLUGS,
  APPLICANT_FIXTURE_PERIOD_IDS,
  getApplicantFixtures,
} from "@dotkomonline/db/fixtures/applicant"
import { COMMITTEE_APPLICATION_PERIOD_FIXTURE_ID } from "@dotkomonline/db/fixtures/committee-application"
import { userId } from "@dotkomonline/db/fixtures/user"
import { getLocalEncryptionRootKey, isDevelopmentEnvironment } from "../../configuration"
import { getCommitteeApplicationRepository } from "../../modules/committee-application/committee-application-repository"
import { getLocalEncryptionKeyProvider } from "../../modules/encryption/encryption-service"
import { Auth0ProviderSchema } from "../../modules/user/user"
import { DEFAULT_ORGANIZER_IDS, writeApplicationFixtures } from "./write-application-fixtures"

const EDITABLE_PERIOD_IDS = [
  COMMITTEE_APPLICATION_PERIOD_FIXTURE_ID,
  APPLICANT_FIXTURE_PERIOD_IDS.open,
  APPLICANT_FIXTURE_PERIOD_IDS.readyForMatching,
  APPLICANT_FIXTURE_PERIOD_IDS.lastYear,
]

if (process.env.DATABASE_URL === undefined) {
  throw new Error("Missing database url")
}

if (process.env.DATABASE_URL.includes("prod")) {
  throw new Error("Tried adding fixtures to a production database")
}

const db = createPrisma(process.env.DATABASE_URL)

const groupCount = await db.group.count({
  where: {
    slug: {
      in: APPLICANT_FIXTURE_GROUP_SLUGS,
    },
  },
})

if (groupCount !== APPLICANT_FIXTURE_GROUP_SLUGS.length) {
  throw new Error("Missing committees. You need to apply the regular fixtures first.")
}

const fixtures = getApplicantFixtures()
const repository = getCommitteeApplicationRepository(getLocalEncryptionKeyProvider(getLocalEncryptionRootKey()))
// Earlier fixture runs also created a separate period for unpublished matches.
const periodIds = [...Object.values(APPLICANT_FIXTURE_PERIOD_IDS), "0f5e8a4c-2d1b-4c3a-9e7f-6a5b4c3d2e03"]
const fixtureUsers = {
  email: {
    endsWith: `@${APPLICANT_FIXTURE_EMAIL_DOMAIN}`,
  },
}

await db.$transaction(
  async (handle) => {
    await handle.committeeApplicationPeriod.deleteMany({
      where: {
        id: {
          in: periodIds,
        },
      },
    })
    await handle.membership.deleteMany({
      where: {
        user: fixtureUsers,
      },
    })
    await handle.user.deleteMany({
      where: fixtureUsers,
    })

    await handle.user.createMany({
      data: fixtures.users,
    })
    await handle.membership.createMany({
      data: fixtures.memberships,
    })
    await handle.privacyPermissions.createMany({
      data: fixtures.privacyPermissions,
    })
    await handle.notificationPermissions.createMany({
      data: fixtures.notificationPermissions,
    })
    await handle.groupMembership.createMany({
      data: fixtures.groupMemberships,
    })

    for (const period of fixtures.periods) {
      await writeApplicationFixtures(handle, repository, period)
    }

    if (isDevelopmentEnvironment) {
      await assignLocalOrganizer(handle)
    }
  },
  { timeout: 120_000 }
)

console.log(`Applied applicant fixtures for ${fixtures.periods.length} periods and ${fixtures.users.length} users`)

await db.$disconnect()

async function assignLocalOrganizer(handle: DBHandle) {
  const providerFilters = Auth0ProviderSchema.options.map((provider) => ({
    id: {
      startsWith: `${provider}|`,
    },
  }))
  const localUsers = await handle.user.findMany({
    where: {
      OR: providerFilters,
    },
    select: {
      id: true,
    },
    take: 2,
  })

  if (localUsers.length !== 1) {
    console.warn(
      "A local user was not found. You will not be an organizer for the committee application periods.\n\nReset the database, log in locally, and run fixtures again to become an organizer."
    )

    return
  }

  const periods = await handle.committeeApplicationPeriod.findMany({
    where: {
      id: {
        in: EDITABLE_PERIOD_IDS,
      },
    },
    include: {
      organizers: {
        select: {
          userId: true,
        },
      },
    },
  })

  const defaultOrganizerIds = new Set(DEFAULT_ORGANIZER_IDS)

  for (const period of periods) {
    const hasOnlyDefaultOrganizers =
      period.organizers.length === defaultOrganizerIds.size &&
      period.organizers.every((organizer) => defaultOrganizerIds.has(organizer.userId))

    if (!hasOnlyDefaultOrganizers) {
      continue
    }

    await handle.committeeApplicationPeriodOrganizer.deleteMany({
      where: {
        applicationPeriodId: period.id,
      },
    })
    await handle.committeeApplicationPeriodOrganizer.createMany({
      data: [
        { applicationPeriodId: period.id, userId: localUsers[0].id },
        { applicationPeriodId: period.id, userId: userId("berta") },
      ],
    })
  }
}
