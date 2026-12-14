import assert from "node:assert/strict"
import { test } from "node:test"
import { TZDate } from "@date-fns/tz"
import { CommitteeApplicationGroupType, CommitteeApplicationInterviewDuration, Gender } from "../"
import {
  APPLICANT_FIXTURE_EMAIL_DOMAIN,
  APPLICANT_FIXTURE_GROUP_SLUGS,
  APPLICANT_FIXTURE_PERIOD_IDS,
  APPLICANTS_PER_PERIOD,
  getApplicantFixtures,
} from "./applicant"
import { getCommitteeApplicationFixtures } from "./committee-application"
import { getGroupFixtures } from "./group"
import { getUserFixtures } from "./user"

const NOW = new Date("2026-10-14T09:30:00Z")
const MAZEMAP_ROOM_LINK_PATTERN = /^https:\/\/use\.mazemap\.com\/#v=1&campusid=\d+&sharepoitype=poi&sharepoi=\d+$/
const BUFFER_MILLISECONDS = 15 * 60_000

const fixtures = getApplicantFixtures(NOW)

function osloCalendarDate(date: Date) {
  const osloDate = new TZDate(date, "Europe/Oslo")
  return Date.UTC(osloDate.getFullYear(), osloDate.getMonth(), osloDate.getDate())
}

function assertWithinInterviewHours(
  startsAt: Date,
  endsAt: Date,
  period: (typeof fixtures.periods)[number]["applicationPeriod"]
) {
  const start = new TZDate(startsAt, "Europe/Oslo")
  const end = new TZDate(endsAt, "Europe/Oslo")
  assert.ok(startsAt < endsAt)
  assert.equal(osloCalendarDate(startsAt), osloCalendarDate(endsAt))
  assert.ok(start.getDay() >= 1 && start.getDay() <= 5)
  assert.ok(start.getHours() >= 9)
  assert.ok(end.getHours() < 17 || (end.getHours() === 17 && end.getMinutes() === 0))
  assert.ok(osloCalendarDate(startsAt) >= period.interviewsStartDate.getTime())
  assert.ok(osloCalendarDate(startsAt) <= period.interviewsEndDate.getTime())
}

test("fixtures are deterministic for the same point in time", () => {
  const again = getApplicantFixtures(NOW)
  assert.deepEqual(again, fixtures)
})

test("user ids stay stable when the fixtures are generated at another time", () => {
  const later = getApplicantFixtures(new Date("2027-03-02T15:00:00Z"))
  assert.deepEqual(
    later.users.map((user) => user.id),
    fixtures.users.map((user) => user.id)
  )
})

test("bulk users have contact details and never collide with the primary fixtures", () => {
  const primaryUsers = getUserFixtures()
  const primaryIds = new Set<string>(primaryUsers.map((user) => user.id))
  const primaryUsernames = new Set<string>(primaryUsers.map((user) => user.username))
  assert.ok(fixtures.users.length >= 900)
  assert.equal(new Set(fixtures.users.map((user) => user.id)).size, fixtures.users.length)
  assert.equal(new Set(fixtures.users.map((user) => user.username)).size, fixtures.users.length)
  assert.equal(new Set(fixtures.users.map((user) => user.email)).size, fixtures.users.length)

  for (const user of fixtures.users) {
    assert.ok(!primaryIds.has(user.id))
    assert.ok(!primaryUsernames.has(user.username))
    assert.ok(user.username.startsWith("opptak-"))
    assert.match(user.email ?? "", new RegExp(`^[a-z0-9.]+@${APPLICANT_FIXTURE_EMAIL_DOMAIN.replace(".", "\\.")}$`))
    assert.match(user.phone ?? "", /^\+47 [49]\d{2} \d{2} \d{3}$/)
    assert.ok((user.name ?? "").length > 0)
  }

  for (const users of [fixtures.memberships, fixtures.privacyPermissions, fixtures.notificationPermissions]) {
    assert.deepEqual(new Set(users.map((row) => row.userId)), new Set(fixtures.users.map((user) => user.id)))
  }
})

test("each committee has between 10 and 15 active members from the bulk users", () => {
  const groupSlugs = new Set<string>(getGroupFixtures().map((group) => group.slug))
  const userIds = new Set(fixtures.users.map((user) => user.id))

  for (const slug of APPLICANT_FIXTURE_GROUP_SLUGS) {
    assert.ok(groupSlugs.has(slug))
    const members = fixtures.groupMemberships.filter((membership) => membership.groupId === slug)
    assert.ok(members.length >= 10 && members.length <= 15, `${slug} has ${members.length} members`)

    for (const membership of members) {
      assert.ok(userIds.has(membership.userId))
      assert.equal(membership.end, null)
      assert.ok(membership.start <= NOW)
    }
  }
})

test("the combined fixtures cover a draft, open applications, upcoming interviews and two past intakes", () => {
  const primary = getCommitteeApplicationFixtures(getUserFixtures(), NOW)
  const periods = [primary, ...fixtures.periods].map(({ applicationPeriod }) => applicationPeriod)

  assert.equal(periods.length, 5)
  assert.equal(new Set(periods.map((period) => period.id)).size, 5)
  assert.equal(new Set(periods.map((period) => period.name)).size, 5)
  assert.equal(primary.applicationPeriod.isDraft, true)

  const [current, upcoming, lastYear, twoYearsAgo] = fixtures.periods
  assert.ok(current.applicationPeriod.applicationsOpenAt <= NOW)
  assert.ok(current.applicationPeriod.applicationsCloseAt > NOW)
  assert.equal(current.applicationPeriod.isDraft, false)
  assert.equal(current.applicationPeriod.interviewsPublishedAt, null)
  assert.equal(current.interviews.length, 0)
  assert.ok(upcoming.applicationPeriod.applicationsCloseAt < NOW)
  assert.ok(upcoming.applicationPeriod.interviewsStartDate > NOW)
  assert.equal(upcoming.applicationPeriod.interviewsPublishedAt, null)
  assert.equal(upcoming.interviews.length, 0)

  assert.equal(lastYear.applicationPeriod.id, APPLICANT_FIXTURE_PERIOD_IDS.lastYear)
  assert.equal(lastYear.applicationPeriod.interviewsEndDate.getUTCFullYear(), NOW.getUTCFullYear() - 1)
  assert.equal(twoYearsAgo.applicationPeriod.id, APPLICANT_FIXTURE_PERIOD_IDS.twoYearsAgo)
  assert.equal(twoYearsAgo.applicationPeriod.interviewsEndDate.getUTCFullYear(), NOW.getUTCFullYear() - 2)

  for (const { applicationPeriod, interviews } of [lastYear, twoYearsAgo]) {
    assert.ok(applicationPeriod.interviewsPublishedAt)
    assert.ok(applicationPeriod.interviewsPublishedAt > applicationPeriod.applicationsCloseAt)
    assert.ok(applicationPeriod.interviewsPublishedAt < applicationPeriod.interviewsStartDate)
    assert.ok(interviews.length > 0)
  }
})

for (const periodFixtures of fixtures.periods) {
  const { applicationPeriod: period, groups: periodGroups } = periodFixtures

  test(`applications follow the selection rules (${period.name})`, () => {
    const users = new Map(fixtures.users.map((user) => [user.id, user]))
    const groups = new Map(periodGroups.map((group) => [group.id, group]))

    const applications = periodFixtures.applications
    assert.equal(applications.length, APPLICANTS_PER_PERIOD)
    assert.equal(new Set(applications.map((application) => application.userId)).size, applications.length)
    assert.deepEqual(new Set(periodGroups.map((group) => group.groupId)), new Set(APPLICANT_FIXTURE_GROUP_SLUGS))

    for (const application of applications) {
      const applicant = users.get(application.userId)
      assert.ok(applicant)
      assert.ok(application.aboutMe.length > 0)
      assert.ok(application.studyYear !== null && application.studyYear !== undefined)
      assert.ok(application.studyYear >= 1 && application.studyYear <= 5)
      assert.ok(application.createdAt >= period.applicationsOpenAt)
      assert.ok(application.createdAt <= period.applicationsCloseAt && application.createdAt <= NOW)

      const selections = periodFixtures.groupSelections.filter(
        (selection) => selection.applicationId === application.id
      )
      assert.ok(selections.length > 0)
      assert.equal(new Set(selections.map((selection) => selection.applicationGroupId)).size, selections.length)
      const ranks = selections
        .map((selection) => selection.rank)
        .filter((rank): rank is number => rank !== null && rank !== undefined)
        .sort((first, second) => first - second)
      assert.ok(ranks.length <= 3)
      assert.deepEqual(
        ranks,
        Array.from({ length: ranks.length }, (_, index) => index + 1)
      )

      for (const selection of selections) {
        const group = groups.get(selection.applicationGroupId)
        assert.ok(group)
        assert.equal(group.applicationPeriodId, period.id)
        assert.equal(selection.applicationPeriodId, period.id)
        assert.equal(selection.rank === null, group.type === CommitteeApplicationGroupType.ADDITIVE)

        if (group.groupId === "feminit") {
          assert.equal(applicant.gender, Gender.FEMALE)
        }
      }

      const availability = periodFixtures.availabilityBlocks.filter((block) => block.applicationId === application.id)
      assert.ok(availability.length >= 3)

      for (const block of availability) {
        assertWithinInterviewHours(new Date(block.startsAt), new Date(block.endsAt), period)
      }
    }
  })

  test(`interview blocks are valid for the admin availability page (${period.name})`, () => {
    const groups = new Map(periodGroups.map((group) => [group.id, group]))

    for (const block of periodFixtures.interviewBlocks) {
      const group = groups.get(block.applicationGroupId)
      assert.ok(group)
      assertWithinInterviewHours(block.startsAt, block.endsAt, period)
      assert.ok(block.locationName.trim().length > 0)
      assert.match(block.locationUrl ?? "", MAZEMAP_ROOM_LINK_PATTERN)

      const otherBlocksInRoom = periodFixtures.interviewBlocks.filter((candidate) => {
        const candidateGroup = groups.get(candidate.applicationGroupId)
        return (
          candidate.id !== block.id &&
          candidateGroup?.applicationPeriodId === group.applicationPeriodId &&
          candidate.locationName === block.locationName
        )
      })

      for (const other of otherBlocksInRoom) {
        assert.ok(other.endsAt <= block.startsAt || other.startsAt >= block.endsAt, "room double-booked")
      }
    }
  })

  test(`generated interviews satisfy the same rules the backend checks on confirm (${period.name})`, () => {
    const groups = new Map(periodGroups.map((group) => [group.id, group]))
    const selections = new Map(periodFixtures.groupSelections.map((selection) => [selection.id, selection]))
    const blocks = new Map(periodFixtures.interviewBlocks.map((block) => [block.id, block]))
    const interviewsByApplication = new Map<string, typeof periodFixtures.interviews>()

    assert.equal(
      new Set(periodFixtures.interviews.map((interview) => interview.groupSelectionId)).size,
      periodFixtures.interviews.length
    )
    assert.equal(
      new Set(
        periodFixtures.interviews.map(
          (interview) => `${interview.interviewBlockId}|${interview.startsAt.toISOString()}`
        )
      ).size,
      periodFixtures.interviews.length
    )

    for (const interview of periodFixtures.interviews) {
      const selection = selections.get(interview.groupSelectionId)
      const group = groups.get(interview.applicationGroupId)
      const block = blocks.get(interview.interviewBlockId)
      assert.ok(selection && group && block)
      assert.equal(selection.applicationGroupId, group.id)
      assert.equal(block.applicationGroupId, group.id)
      assertWithinInterviewHours(interview.startsAt, interview.endsAt, period)

      const minutes = group.interviewDuration === CommitteeApplicationInterviewDuration.MINUTES_30 ? 30 : 20
      assert.equal(interview.endsAt.getTime() - interview.startsAt.getTime(), minutes * 60_000)
      assert.ok(interview.startsAt >= block.startsAt && interview.endsAt <= block.endsAt)

      const availability = periodFixtures.availabilityBlocks.filter(
        (candidate) => candidate.applicationId === selection.applicationId
      )
      assert.ok(
        availability.some(
          (candidate) =>
            new Date(candidate.startsAt) <= interview.startsAt && new Date(candidate.endsAt) >= interview.endsAt
        ),
        "interview outside applicant availability"
      )

      const applicationInterviews = interviewsByApplication.get(selection.applicationId) ?? []
      applicationInterviews.push(interview)
      interviewsByApplication.set(selection.applicationId, applicationInterviews)
    }

    for (const applicationInterviews of interviewsByApplication.values()) {
      const sorted = applicationInterviews.toSorted(
        (first, second) => first.startsAt.getTime() - second.startsAt.getTime()
      )

      for (let index = 1; index < sorted.length; index += 1) {
        assert.ok(
          sorted[index].startsAt.getTime() - sorted[index - 1].endsAt.getTime() >= BUFFER_MILLISECONDS,
          "applicant has less than 15 minutes between interviews"
        )
      }
    }

    if (period.interviewsPublishedAt !== null) {
      const periodSelections = periodFixtures.groupSelections
      const interviewed = periodSelections.filter((selection) =>
        periodFixtures.interviews.some((interview) => interview.groupSelectionId === selection.id)
      )
      const matchedShare = interviewed.length / periodSelections.length
      assert.ok(matchedShare > 0.85 && matchedShare < 1, `matched share ${matchedShare}`)
    }
  })

  test(`interview attendees are members of the committee they interview for (${period.name})`, () => {
    const groups = new Map(periodGroups.map((group) => [group.id, group]))
    const selections = new Map(periodFixtures.groupSelections.map((selection) => [selection.id, selection]))
    const keys = new Set<string>()
    assert.equal(periodFixtures.interviewAttendees.length > 0, period.id !== APPLICANT_FIXTURE_PERIOD_IDS.open)

    for (const attendee of periodFixtures.interviewAttendees) {
      const key = `${attendee.groupSelectionId}|${attendee.userId}`
      assert.ok(!keys.has(key))
      keys.add(key)
      const selection = selections.get(attendee.groupSelectionId)
      assert.ok(selection)
      assert.notEqual(selection.applicationPeriodId, APPLICANT_FIXTURE_PERIOD_IDS.open)
      const group = groups.get(selection.applicationGroupId)
      assert.ok(group)
      assert.ok(
        fixtures.groupMemberships.some(
          (membership) => membership.groupId === group.groupId && membership.userId === attendee.userId
        )
      )
    }
  })
}
