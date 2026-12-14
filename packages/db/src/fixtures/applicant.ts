import { TZDate } from "@date-fns/tz"
import { base, en, Faker, nb_NO } from "@faker-js/faker"
import {
  getAutumnSemesterStart,
  getSpringSemesterStart,
  getNextSemesterStart,
  isSpringSemester,
} from "@dotkomonline/utils"
import { addBusinessDays, addMinutes, addWeeks, set, startOfWeek, subDays, subMonths } from "date-fns"
import {
  CommitteeApplicationGroupType,
  CommitteeApplicationInterviewDuration,
  Gender,
  MembershipSpecialization,
  MembershipType,
  type Prisma,
} from "../"
import {
  ADDITIVE_GROUP_SLUGS,
  EXCLUSIVE_GROUP_SLUGS,
  selectGroups,
  toDateOnly,
  type ApplicationFixture as FixtureSubmission,
  type AttendeeFixture,
  type AvailabilityFixture,
  type GroupSelectionFixture,
  type InterviewFixture,
} from "./committee-application"

export const APPLICANT_FIXTURE_EMAIL_DOMAIN = "opptak.example.com"

export const APPLICANT_FIXTURE_PERIOD_IDS = {
  open: "0f5e8a4c-2d1b-4c3a-9e7f-6a5b4c3d2e01",
  readyForMatching: "0f5e8a4c-2d1b-4c3a-9e7f-6a5b4c3d2e02",
  lastYear: "0f5e8a4c-2d1b-4c3a-9e7f-6a5b4c3d2e04",
  twoYearsAgo: "0f5e8a4c-2d1b-4c3a-9e7f-6a5b4c3d2e05",
} as const

export const APPLICANT_FIXTURE_GROUP_SLUGS = [...EXCLUSIVE_GROUP_SLUGS, ...ADDITIVE_GROUP_SLUGS]

export const APPLICANTS_PER_PERIOD = 250

const SEED = 935
const TIME_ZONE = "Europe/Oslo"
const APPLICANT_POOL_SIZE = 800
const INTERVIEW_DAYS = 10
const APPLICANT_BUFFER_MINUTES = 15

// Real rooms on Gløshaugen, so the MazeMap links in the admin panel point somewhere sensible.
const ROOMS = [
  { name: "Realfagbygget A4-100", poiId: 1000292427 },
  { name: "Realfagbygget A4-119", poiId: 1000292364 },
  { name: "Realfagbygget A4-121", poiId: 1000292464 },
  { name: "Realfagbygget A4-124", poiId: 1000292559 },
  { name: "Realfagbygget A4-132", poiId: 1000292553 },
  { name: "Realfagbygget A4-138", poiId: 1000292558 },
  { name: "Realfagbygget A4-145", poiId: 1000292376 },
  { name: "Realfagbygget A4-147", poiId: 1000292435 },
  { name: "Realfagbygget A3-141", poiId: 6391 },
  { name: "Realfagbygget C3-118", poiId: 7120 },
  { name: "Realfagbygget B1-183C", poiId: 73110 },
  { name: "Kjelhuset KJEL21", poiId: 6656 },
]

type Stage = keyof typeof APPLICANT_FIXTURE_PERIOD_IDS

type Applicant = { id: string; gender: Gender; studyYear: number }
type GroupFixture = Prisma.CommitteeApplicationGroupCreateManyInput & {
  id: string
  applicationPeriodId: string
  interviewDuration: CommitteeApplicationInterviewDuration
}
type ApplicationFixture = FixtureSubmission & { studyYear: number }
type InterviewBlockFixture = Prisma.CommitteeApplicationInterviewBlockCreateManyInput & {
  id: string
  startsAt: Date
  endsAt: Date
}
interface PeriodPlan {
  stage: Stage
  name: string
  applicationsOpenAt: TZDate
  applicationsCloseAt: TZDate
  firstInterviewDay: TZDate
  interviewsPublishedAt: Date | null
}

function atTime(date: TZDate, hours: number, minutes = 0) {
  return set(date, { hours, minutes, seconds: 0, milliseconds: 0 })
}

function toEmailPart(value: string) {
  return value
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "a")
    .normalize("NFD")
    .replace(/[^a-z]/g, "")
}

function getPastIntake(stage: "lastYear" | "twoYearsAgo", year: number): PeriodPlan {
  const applicationsOpenAt = new TZDate(year, 8, 1, TIME_ZONE)

  return {
    stage,
    name: `Hovedopptak ${year}`,
    applicationsOpenAt,
    applicationsCloseAt: atTime(addWeeks(applicationsOpenAt, 1), 22),
    firstInterviewDay: startOfWeek(addWeeks(applicationsOpenAt, 3), { weekStartsOn: 1 }),
    interviewsPublishedAt: addWeeks(applicationsOpenAt, 2),
  }
}

function getPeriodPlans(now: TZDate): PeriodPlan[] {
  const nextMonday = new TZDate(startOfWeek(addWeeks(now, 1), { weekStartsOn: 1 }), TIME_ZONE)
  const openPeriodCloseAt = atTime(addBusinessDays(now, 5), 23, 59)

  return [
    {
      stage: "open",
      name: `Hovedopptak ${now.getFullYear()}`,
      applicationsOpenAt: atTime(subDays(now, 4), 0),
      applicationsCloseAt: openPeriodCloseAt,
      firstInterviewDay: startOfWeek(addWeeks(openPeriodCloseAt, 1), { weekStartsOn: 1 }),
      interviewsPublishedAt: null,
    },
    {
      stage: "readyForMatching",
      name: `Suppleringsopptak ${now.getFullYear()}`,
      applicationsOpenAt: atTime(subDays(now, 21), 0),
      applicationsCloseAt: atTime(subDays(now, 1), 22),
      firstInterviewDay: nextMonday,
      interviewsPublishedAt: null,
    },
    getPastIntake("lastYear", now.getFullYear() - 1),
    getPastIntake("twoYearsAgo", now.getFullYear() - 2),
  ]
}

function createUsers(faker: Faker) {
  const users: (Prisma.UserCreateManyInput & {
    id: string
    privacyPermissionsId: string
    notificationPermissionsId: string
    studyYear: number
  })[] = []

  const createUser = (studyYear: number) => {
    const sex = faker.person.sexType()
    const firstName = faker.person.firstName(sex)
    const lastName = faker.person.lastName()
    const handle = `${toEmailPart(firstName)}.${toEmailPart(lastName)}.${users.length}`
    const user = {
      studyYear,
      id: faker.string.uuid(),
      username: `opptak-${handle.replaceAll(".", "-")}`,
      name: `${firstName} ${lastName}`,
      email: `${handle}@${APPLICANT_FIXTURE_EMAIL_DOMAIN}`,
      phone: `+47 ${faker.helpers.arrayElement(["4", "9"])}${faker.string.numeric(2)} ${faker.string.numeric(2)} ${faker.string.numeric(3)}`,
      gender: sex === "female" ? Gender.FEMALE : Gender.MALE,
      privacyPermissionsId: faker.string.uuid(),
      notificationPermissionsId: faker.string.uuid(),
    }

    users.push(user)

    return user
  }

  const applicantPool = Array.from({ length: APPLICANT_POOL_SIZE }, () =>
    createUser(
      faker.helpers.weightedArrayElement([
        { value: 1, weight: 45 },
        { value: 2, weight: 30 },
        { value: 3, weight: 12 },
        { value: 4, weight: 8 },
        { value: 5, weight: 5 },
      ])
    )
  )

  const membersByGroup = new Map<string, Applicant[]>()

  for (const slug of APPLICANT_FIXTURE_GROUP_SLUGS) {
    const memberCount = faker.number.int({ min: 10, max: 15 })
    membersByGroup.set(
      slug,
      Array.from({ length: memberCount }, () => createUser(faker.number.int({ min: 2, max: 5 })))
    )
  }

  return { users, applicantPool, membersByGroup }
}

function getMembership(userId: string, studyYear: number, now: Date): Prisma.MembershipCreateManyInput {
  const isSpring = isSpringSemester(now)
  const semester = (studyYear - 1) * 2 + (isSpring ? 1 : 0)
  const isMaster = studyYear > 3

  return {
    userId,
    type: isMaster ? MembershipType.MASTER_STUDENT : MembershipType.BACHELOR_STUDENT,
    specialization: isMaster ? MembershipSpecialization.SOFTWARE_ENGINEERING : null,
    start: isSpring ? getSpringSemesterStart(now) : getAutumnSemesterStart(now),
    end: getNextSemesterStart(now),
    semester,
  }
}

function getDurationMinutes(group: GroupFixture) {
  return group.interviewDuration === CommitteeApplicationInterviewDuration.MINUTES_30 ? 30 : 20
}

function createPeriod(
  faker: Faker,
  plan: PeriodPlan,
  now: Date,
  applicantPool: Applicant[],
  membersByGroup: Map<string, Applicant[]>
) {
  const periodId = APPLICANT_FIXTURE_PERIOD_IDS[plan.stage]
  const interviewDays = Array.from({ length: INTERVIEW_DAYS }, (_, dayIndex) =>
    addBusinessDays(plan.firstInterviewDay, dayIndex)
  )

  const period = {
    id: periodId,
    name: plan.name,
    isDraft: false,
    isAcceptingApplications: true,
    applicationsOpenAt: new Date(plan.applicationsOpenAt),
    applicationsCloseAt: new Date(plan.applicationsCloseAt),
    interviewsStartDate: toDateOnly(interviewDays[0]),
    interviewsEndDate: toDateOnly(interviewDays[interviewDays.length - 1]),
    interviewsStartTime: "09:00",
    interviewsEndTime: "17:00",
    interviewsPublishedAt: plan.interviewsPublishedAt,
  }

  const groups: GroupFixture[] = APPLICANT_FIXTURE_GROUP_SLUGS.map((slug) => ({
    id: faker.string.uuid(),
    groupId: slug,
    applicationPeriodId: periodId,
    type: ADDITIVE_GROUP_SLUGS.includes(slug)
      ? CommitteeApplicationGroupType.ADDITIVE
      : CommitteeApplicationGroupType.EXCLUSIVE,
    interviewDuration: faker.helpers.arrayElement([
      CommitteeApplicationInterviewDuration.MINUTES_20,
      CommitteeApplicationInterviewDuration.MINUTES_30,
    ]),
  }))

  // Different popularity weights produce quieter and busier committees.
  const popularity = new Map(groups.map((group) => [group.id, faker.number.int({ min: 1, max: 10 })]))
  const exclusiveGroups = groups.filter((group) => group.type === CommitteeApplicationGroupType.EXCLUSIVE)
  const applicationsCloseAt = Math.min(now.getTime(), period.applicationsCloseAt.getTime())

  const applications: ApplicationFixture[] = []
  const groupSelections: GroupSelectionFixture[] = []
  const availabilityBlocks: AvailabilityFixture[] = []

  for (const applicant of faker.helpers.arrayElements(applicantPool, APPLICANTS_PER_PERIOD)) {
    const eligibleAdditiveGroups = groups.filter(
      (group) =>
        group.type === CommitteeApplicationGroupType.ADDITIVE &&
        (group.groupId !== "feminit" || applicant.gender === Gender.FEMALE)
    )
    const exclusiveCount = faker.helpers.weightedArrayElement([
      { value: 0, weight: 1 },
      { value: 1, weight: 3 },
      { value: 2, weight: 4 },
      { value: 3, weight: 4 },
    ])
    const additiveCount = faker.number.int({
      min: exclusiveCount === 0 ? 1 : 0,
      max: exclusiveCount === 0 ? eligibleAdditiveGroups.length : 1,
    })
    const createdAt = faker.date.between({ from: period.applicationsOpenAt, to: applicationsCloseAt })
    const applicationId = faker.string.uuid()

    applications.push({
      id: applicationId,
      createdAt,
      updatedAt: createdAt,
      aboutMe: faker.lorem.paragraphs(faker.number.int({ min: 1, max: 3 })),
      studyYear: applicant.studyYear,
      userId: applicant.id,
      applicationPeriodId: periodId,
    })

    let nextRank = 1

    for (const group of selectGroups(faker, exclusiveGroups, exclusiveCount, popularity)) {
      groupSelections.push({
        id: faker.string.uuid(),
        applicationId,
        applicationGroupId: group.id,
        applicationPeriodId: periodId,
        rank: nextRank,
      })
      nextRank += 1
    }

    for (const group of selectGroups(faker, eligibleAdditiveGroups, additiveCount, popularity)) {
      groupSelections.push({
        id: faker.string.uuid(),
        applicationId,
        applicationGroupId: group.id,
        applicationPeriodId: periodId,
        rank: null,
      })
    }

    const availableDays = faker.helpers.arrayElements(interviewDays, { min: 3, max: interviewDays.length })

    for (const day of availableDays) {
      const startHalfHour = faker.number.int({ min: 18, max: 26 })
      const endHalfHour = faker.number.int({ min: startHalfHour + 4, max: 34 })

      availabilityBlocks.push({
        id: faker.string.uuid(),
        applicationId,
        startsAt: new Date(atTime(day, Math.floor(startHalfHour / 2), (startHalfHour % 2) * 30)),
        endsAt: new Date(atTime(day, Math.floor(endHalfHour / 2), (endHalfHour % 2) * 30)),
      })
    }
  }

  const interviewBlocks = createInterviewBlocks(faker, groups, groupSelections, interviewDays, plan.stage === "open")
  const interviews =
    plan.interviewsPublishedAt !== null
      ? scheduleInterviews(faker, groups, groupSelections, availabilityBlocks, interviewBlocks)
      : []

  // Committee members sign up to sit in on interviews once applications have closed.
  const interviewAttendees: AttendeeFixture[] = []

  if (plan.stage !== "open") {
    for (const selection of groupSelections) {
      const group = groups.find((candidate) => candidate.id === selection.applicationGroupId)
      const members = membersByGroup.get(group?.groupId ?? "") ?? []

      if (!faker.datatype.boolean({ probability: 0.6 })) {
        continue
      }

      for (const member of faker.helpers.arrayElements(members, { min: 1, max: 3 })) {
        interviewAttendees.push({ groupSelectionId: selection.id, userId: member.id })
      }
    }
  }

  return {
    applicationPeriod: period,
    groups,
    applications,
    groupSelections,
    availabilityBlocks,
    interviewBlocks,
    interviews,
    interviewAttendees,
  }
}

function createInterviewBlocks(
  faker: Faker,
  groups: GroupFixture[],
  groupSelections: GroupSelectionFixture[],
  interviewDays: TZDate[],
  isOpen: boolean
) {
  const interviewBlocks: InterviewBlockFixture[] = []
  const groupsWithBlocks = isOpen ? faker.helpers.arrayElements(groups, Math.floor(groups.length / 2)) : groups

  for (const group of groupsWithBlocks) {
    const room = ROOMS[groups.indexOf(group)]
    const demand = groupSelections.filter((selection) => selection.applicationGroupId === group.id).length
    const requiredMinutes = Math.max(demand * getDurationMinutes(group) * 1.5, 180)
    let reservedMinutes = 0

    for (const day of faker.helpers.shuffle(interviewDays)) {
      if (reservedMinutes >= requiredMinutes) {
        break
      }

      const [startHour, endHour] = faker.helpers.arrayElement([
        [9, 12],
        [12, 16],
        [9, 16],
        [10, 17],
      ])

      interviewBlocks.push({
        id: faker.string.uuid(),
        applicationGroupId: group.id,
        startsAt: new Date(atTime(day, startHour)),
        endsAt: new Date(atTime(day, endHour)),
        locationName: room.name,
        locationUrl: `https://use.mazemap.com/#v=1&campusid=1&sharepoitype=poi&sharepoi=${room.poiId}`,
      })
      reservedMinutes += (endHour - startHour) * 60
    }
  }

  return interviewBlocks
}

function scheduleInterviews(
  faker: Faker,
  groups: GroupFixture[],
  groupSelections: GroupSelectionFixture[],
  availabilityBlocks: AvailabilityFixture[],
  interviewBlocks: InterviewBlockFixture[]
) {
  type Slot = Omit<InterviewFixture, "id" | "groupSelectionId">
  const slotsByGroup = new Map<string, Slot[]>()

  for (const group of groups) {
    const slots: Slot[] = []
    const duration = getDurationMinutes(group)
    const blocks = interviewBlocks.filter((block) => block.applicationGroupId === group.id)

    for (const block of blocks) {
      let startsAt = block.startsAt
      let endsAt = addMinutes(startsAt, duration)

      while (endsAt <= block.endsAt) {
        slots.push({ applicationGroupId: group.id, interviewBlockId: block.id, startsAt, endsAt })
        startsAt = endsAt
        endsAt = addMinutes(startsAt, duration)
      }
    }

    slotsByGroup.set(
      group.id,
      slots.sort((first, second) => first.startsAt.getTime() - second.startsAt.getTime())
    )
  }

  const availabilityByApplication = Map.groupBy(availabilityBlocks, (window) => window.applicationId)
  const interviewsByApplication = new Map<string, InterviewFixture[]>()

  for (const selection of faker.helpers.shuffle(groupSelections)) {
    // We leave some selections unanswered so the unmatched applicant list has examples.
    if (faker.datatype.boolean({ probability: 0.04 })) {
      continue
    }

    const slots = slotsByGroup.get(selection.applicationGroupId) ?? []
    const availability = availabilityByApplication.get(selection.applicationId) ?? []
    const interviews = interviewsByApplication.get(selection.applicationId) ?? []
    const index = slots.findIndex(({ startsAt, endsAt }) => {
      const isAvailable = availability.some((window) => window.startsAt <= startsAt && window.endsAt >= endsAt)
      const hasBuffer = interviews.every(
        (interview) =>
          startsAt >= addMinutes(interview.endsAt, APPLICANT_BUFFER_MINUTES) ||
          endsAt <= addMinutes(interview.startsAt, -APPLICANT_BUFFER_MINUTES)
      )

      return isAvailable && hasBuffer
    })

    if (index === -1) {
      continue
    }

    const [slot] = slots.splice(index, 1)
    interviews.push({ ...slot, id: faker.string.uuid(), groupSelectionId: selection.id })
    interviewsByApplication.set(selection.applicationId, interviews)
  }

  return Array.from(interviewsByApplication.values()).flat()
}

export function getApplicantFixtures(currentTime = new Date()) {
  const faker = new Faker({ locale: [nb_NO, en, base] })
  faker.seed(SEED)

  // Users are generated before anything time dependent, so their IDs stay the same no matter when fixtures are applied.
  const { users, applicantPool, membersByGroup } = createUsers(faker)
  const now = new TZDate(currentTime, TIME_ZONE)

  const groupMemberships: Prisma.GroupMembershipCreateManyInput[] = []

  for (const [slug, members] of membersByGroup) {
    for (const member of members) {
      groupMemberships.push({
        id: faker.string.uuid(),
        userId: member.id,
        groupId: slug,
        start: subMonths(currentTime, faker.number.int({ min: 1, max: 24 })),
        end: null,
      })
    }
  }

  const periods = getPeriodPlans(now).map((plan) =>
    createPeriod(faker, plan, currentTime, applicantPool, membersByGroup)
  )

  return {
    users: users.map(({ studyYear, ...user }) => user),
    memberships: users.map((user) => getMembership(user.id, user.studyYear, now)),
    privacyPermissions: users.map((user) => ({
      id: user.privacyPermissionsId,
      userId: user.id,
      attendanceVisible: true,
    })) satisfies Prisma.PrivacyPermissionsCreateManyInput[],
    notificationPermissions: users.map((user) => ({
      id: user.notificationPermissionsId,
      userId: user.id,
    })) satisfies Prisma.NotificationPermissionsCreateManyInput[],
    groupMemberships,
    periods,
  }
}
