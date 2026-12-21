import { tz } from "@date-fns/tz"
import {
  addHours,
  addMinutes,
  areIntervalsOverlapping,
  compareAsc,
  differenceInMilliseconds,
  formatDate,
  getTime,
  hoursToMilliseconds,
  isAfter,
  isBefore,
  max,
  min,
  minutesToMilliseconds,
  minutesToSeconds,
  startOfDay,
  toDate,
} from "date-fns"
import loadHighs, { type LegacyHighsSolution } from "highs"
import { z } from "zod"
import { IllegalStateError, InvalidArgumentError, ResourceExhaustedError } from "../../../error"
import {
  COMMITTEE_APPLICATION_APPLICANT_BUFFER_MINUTES,
  COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES,
  COMMITTEE_APPLICATION_TIME_ZONE,
  type CommitteeApplicationInterviewAvailability,
  CommitteeApplicationGroupSchema,
  CommitteeApplicationGroupSelectionSchema,
  CommitteeApplicationInterviewIntervalSchema,
  CommitteeApplicationInterviewAssignmentSchema,
  type CommitteeApplicationInterviewAssignment,
} from "../committee-application"

// We turn interview scheduling into a mixed-integer linear program. We give HiGHS every booking that fits the
// applicant's and committee's availability, then tell it which bookings can coexist. This lets us move one applicant to
// a different room or time when that's the only way to fit someone else in.
//
// We solve the same scheduling problem several times because our priorities have a strict order. Once we know how many
// interviews we can schedule, for example, we can look for better times while requiring that many interviews.

// The penalties are fractions, so we need to allow for some rounding error.
export const COMMITTEE_APPLICATION_INTERVIEW_PREFERENCE_TOLERANCE = 1e-7

// In testing, this never took nearly this long even with 1000 applicants (which is wholly unrealistic for Online), so
// if it times out, there is likely a technical fault.
const MATCHING_TIME_LIMIT_SECONDS = minutesToSeconds(3)

const INTERVIEW_DATE_CONTEXT = {
  in: tz(COMMITTEE_APPLICATION_TIME_ZONE),
}

export const CommitteeApplicationInterviewMatchingInputSchema = z.object({
  publicationReferenceTime: z.date(),
  applications: z.array(
    z.object({
      id: z.string(),
    })
  ),
  groups: CommitteeApplicationGroupSchema.pick({
    id: true,
    interviewDuration: true,
  }).array(),
  groupSelections: CommitteeApplicationGroupSelectionSchema.omit({
    rank: true,
  })
    .extend({
      applicationId: z.string(),
    })
    .array(),
  availabilityBlocks: CommitteeApplicationInterviewIntervalSchema.safeExtend({
    applicationId: z.string(),
  }).array(),
  interviewBlocks: CommitteeApplicationInterviewIntervalSchema.safeExtend({
    id: z.string(),
    applicationGroupId: z.string(),
    locationName: z.string(),
  }).array(),
})

export type CommitteeApplicationInterviewMatchingInput = z.infer<
  typeof CommitteeApplicationInterviewMatchingInputSchema
>

export const CommitteeApplicationInterviewMatchingResultSchema = z.object({
  objectiveValue: z.number(),
  interviews: CommitteeApplicationInterviewAssignmentSchema.array(),
})

export type CommitteeApplicationInterviewMatchingResult = z.infer<
  typeof CommitteeApplicationInterviewMatchingResultSchema
>

export type CommitteeApplicationInterviewMatcher = (
  input: CommitteeApplicationInterviewMatchingInput
) => Promise<{ interviews: CommitteeApplicationInterviewAssignment[] }>

interface InterviewSlot extends CommitteeApplicationInterviewAvailability {
  applicationGroupId: string
  blockIdByRoom: Map<string, string>
  penalties: ReturnType<typeof getInterviewPreferencePenalties>
}

// We keep the room and the original interview block on each candidate. If Dotkom has two rooms at 10:00, booking Brage
// in room A leaves room B available for another applicant. We need to know which room HiGHS chose when we turn the
// solution back into interviews.
interface CandidateAssignment {
  variableName: string
  applicationId: string
  groupSelectionId: string
  interviewBlockId: string
  roomName: string
  slot: InterviewSlot
}

interface MatchingModel {
  constraints: string[]
  binaryVariables: string[]
}

let solverPromise: ReturnType<typeof loadHighs> | undefined

function mergeAvailability(intervals: CommitteeApplicationInterviewAvailability[]) {
  const sortedIntervals = intervals.toSorted((first, second) => compareAsc(first.startsAt, second.startsAt))
  const mergedIntervals: CommitteeApplicationInterviewAvailability[] = []

  for (const interval of sortedIntervals) {
    const previousInterval = mergedIntervals.at(-1)

    // We care whether the applicant can stay for the whole interview. If they entered 09:00-09:15 and 09:15-09:30
    // separately, we can still give them a 30-minute interview at 09:00. If there's a gap, we keep the blocks apart.
    if (previousInterval !== undefined && compareAsc(interval.startsAt, previousInterval.endsAt) <= 0) {
      previousInterval.endsAt = max([previousInterval.endsAt, interval.endsAt])
    } else {
      mergedIntervals.push({ ...interval })
    }
  }

  return mergedIntervals
}

function getSlotsByGroup(input: CommitteeApplicationInterviewMatchingInput) {
  const blocksByGroup = Map.groupBy(input.interviewBlocks, (block) => block.applicationGroupId)
  const slotsByGroup = new Map<string, InterviewSlot[]>()

  for (const group of input.groups) {
    const durationMinutes = COMMITTEE_APPLICATION_INTERVIEW_DURATION_MINUTES[group.interviewDuration]
    const slotsByStart = new Map<number, InterviewSlot>()

    for (const block of blocksByGroup.get(group.id) ?? []) {
      let startsAt = block.startsAt
      let endsAt = addMinutes(startsAt, durationMinutes)

      while (compareAsc(endsAt, block.endsAt) <= 0) {
        // We combine a committee's rooms into one slot when their interview times line up. We can use the start time to
        // identify that slot because the committee uses the same interview duration in all its rooms.
        const startMilliseconds = getTime(startsAt)
        let slot = slotsByStart.get(startMilliseconds)

        if (slot === undefined) {
          const penalties = getInterviewPreferencePenalties({ startsAt, endsAt }, input.publicationReferenceTime)

          slot = {
            startsAt,
            endsAt,
            applicationGroupId: group.id,
            blockIdByRoom: new Map(),
            penalties,
          }

          slotsByStart.set(startMilliseconds, slot)
        }

        // We keep one block per room here. If the same room was entered twice, counting both blocks would let us
        // promise two applicants the same room at the same time.
        if (!slot.blockIdByRoom.has(block.locationName)) {
          slot.blockIdByRoom.set(block.locationName, block.id)
        }

        startsAt = endsAt
        endsAt = addMinutes(startsAt, durationMinutes)
      }
    }

    slotsByGroup.set(group.id, [...slotsByStart.values()])
  }

  return slotsByGroup
}

function getCandidateAssignments(input: CommitteeApplicationInterviewMatchingInput) {
  const slotsByGroup = getSlotsByGroup(input)
  const blocksByApplication = Map.groupBy(input.availabilityBlocks, (block) => block.applicationId)
  const availabilityByApplication = new Map(
    input.applications.map(({ id }) => [id, mergeAvailability(blocksByApplication.get(id) ?? [])])
  )

  const candidates: CandidateAssignment[] = []

  // We start from the committees each applicant actually selected. For each selection, we keep every room and time they
  // could use, even if another applicant could use it too. If we picked the first available slot here, we could take
  // the only slot that works for someone else before the solver gets to consider them together.
  for (const selection of input.groupSelections) {
    const groupSlots = slotsByGroup.get(selection.applicationGroupId)
    const availability = availabilityByApplication.get(selection.applicationId)

    if (availability === undefined || groupSlots === undefined) {
      throw new InvalidArgumentError(`GroupSelection(ID=${selection.id}) references an unknown application or group`)
    }

    for (const slot of groupSlots) {
      if (isBefore(slot.startsAt, input.publicationReferenceTime)) {
        continue
      }

      const isApplicantAvailable = availability.some((interval) => {
        return !isBefore(slot.startsAt, interval.startsAt) && !isAfter(slot.endsAt, interval.endsAt)
      })

      if (!isApplicantAvailable) {
        continue
      }

      for (const [roomName, interviewBlockId] of slot.blockIdByRoom) {
        candidates.push({
          variableName: `assignment_${candidates.length}`,
          applicationId: selection.applicationId,
          groupSelectionId: selection.id,
          interviewBlockId,
          roomName,
          slot,
        })
      }
    }
  }

  return candidates
}

function assignmentSum(candidates: CandidateAssignment[]) {
  return candidates.map((candidate) => candidate.variableName).join(" + ")
}

function addCapacityConstraint(model: MatchingModel, candidates: CandidateAssignment[], capacity: number) {
  model.constraints.push(`constraint_${model.constraints.length}: ${assignmentSum(candidates)} <= ${capacity}`)
}

/**
 * We check rooms and applicants separately because they become available again at different times. If an interview ends
 * at 10:20, the room can host another applicant at 10:20, but the first applicant needs until 10:35 to get to their
 * next interview. We include that travel time when checking the applicant's schedule.
 */
function preventDoubleBooking(model: MatchingModel, candidates: CandidateAssignment[], bufferMinutes: number) {
  const candidatesBySlot = Map.groupBy(candidates, (candidate) => candidate.slot)
  const slotsWithBuffer = Array.from(candidatesBySlot, ([slot, assignments]) => ({
    interval: {
      start: slot.startsAt,
      end: addMinutes(slot.endsAt, bufferMinutes),
    },
    assignments,
  }))

  for (const [slotIndex, slot] of slotsWithBuffer.entries()) {
    addCapacityConstraint(model, slot.assignments, 1)

    for (const otherSlot of slotsWithBuffer.slice(slotIndex + 1)) {
      if (areIntervalsOverlapping(slot.interval, otherSlot.interval)) {
        addCapacityConstraint(model, [...slot.assignments, ...otherSlot.assignments], 1)
      }
    }
  }
}

/**
 * We sometimes need to know whether any interview was booked. For example, an applicant with three interviews counts
 * once when we measure how many applicants we reached. We use a single yes-or-no variable for that question.
 *
 * We need both constraints because HiGHS chooses the value of this variable along with the bookings. If it chooses 1,
 * we require at least one booking to back that up. If it chooses 0, we require all the bookings to be zero too. We use
 * the same rule later to tell whether a committee actually uses a day or a slot.
 */
function trackWhetherAnyInterviewIsScheduled(
  model: MatchingModel,
  variableName: string,
  candidates: CandidateAssignment[],
  maximumInterviews: number
) {
  const interviewCount = assignmentSum(candidates)

  model.binaryVariables.push(variableName)
  model.constraints.push(
    `${variableName}_lower: ${interviewCount} - ${variableName} >= 0`,
    `${variableName}_upper: ${interviewCount} - ${maximumInterviews} ${variableName} <= 0`
  )
}

function countSelections(candidates: CandidateAssignment[]) {
  return new Set(candidates.map((candidate) => candidate.groupSelectionId)).size
}

function buildMatchingModel(
  candidates: CandidateAssignment[],
  candidatesBySlot: Map<InterviewSlot, CandidateAssignment[]>
) {
  const model: MatchingModel = {
    constraints: [],
    binaryVariables: candidates.map((candidate) => candidate.variableName),
  }

  for (const [slot, assignments] of candidatesBySlot) {
    addCapacityConstraint(model, assignments, slot.blockIdByRoom.size)
  }

  // We may have several times and rooms for the same application to Dotkom. They are alternatives for one interview, so
  // choosing any one of them must rule out the rest for that selection.
  const candidatesBySelection = Map.groupBy(candidates, (candidate) => candidate.groupSelectionId)

  for (const assignments of candidatesBySelection.values()) {
    addCapacityConstraint(model, assignments, 1)
  }

  // We also check the actual room across slots. If Dotkom entered blocks starting at 10:00 and 10:15 for the same room,
  // two 30-minute interviews could each fit their own slot and still double-book the room.
  const candidatesByRoom = Map.groupBy(candidates, (candidate) =>
    JSON.stringify([candidate.slot.applicationGroupId, candidate.roomName])
  )

  for (const assignments of candidatesByRoom.values()) {
    preventDoubleBooking(model, assignments, 0)
  }

  const candidatesByApplication = Map.groupBy(candidates, (candidate) => candidate.applicationId)
  const applicantCoverageVariables: string[] = []

  for (const assignments of candidatesByApplication.values()) {
    preventDoubleBooking(model, assignments, COMMITTEE_APPLICATION_APPLICANT_BUFFER_MINUTES)

    const applicantHasInterviewVariable = `applicant_covered_${applicantCoverageVariables.length}`
    trackWhetherAnyInterviewIsScheduled(model, applicantHasInterviewVariable, assignments, countSelections(assignments))
    applicantCoverageVariables.push(applicantHasInterviewVariable)
  }

  return { model, applicantCoverageVariables }
}

/**
 * We group interviews because a good time for each applicant can still leave the committee waiting around. For example,
 * two 30-minute interviews with half an hour between them take up 90 minutes of the committee's day. We can bring that
 * down to 60 minutes if the earlier priorities allow us to book them back to back.
 *
 * We measure one span across all of a committee's rooms on each Oslo calendar day. That way two interviews running in
 * parallel count only once towards the time the committee spends there.
 */
function addCommitteeDaySpans(model: MatchingModel, candidatesBySlot: Map<InterviewSlot, CandidateAssignment[]>) {
  const committeeDays = Map.groupBy(candidatesBySlot, ([slot]) => {
    const localDate = formatDate(slot.startsAt, "yyyy-MM-dd", INTERVIEW_DATE_CONTEXT)

    return JSON.stringify([slot.applicationGroupId, localDate])
  })

  const spans: string[] = []

  for (const daySlots of committeeDays.values()) {
    const dayIndex = spans.length
    const startVariable = `committee_day_start_${dayIndex}`
    const endVariable = `committee_day_end_${dayIndex}`

    // We don't know the committee's first or last booking yet, so we let HiGHS choose both ends of the span. We count
    // minutes from the earliest possible slot. That gives us a finite upper bound for a day with interviews, and lets
    // us force both ends to zero when the committee has no bookings that day.
    const earliestSlotStart = min(daySlots.map(([slot]) => slot.startsAt))
    const latestSlotEnd = max(daySlots.map(([slot]) => slot.endsAt))
    const maximumSpanMinutes = differenceInMilliseconds(latestSlotEnd, earliestSlotStart) / minutesToMilliseconds(1)
    const assignments = daySlots.flatMap(([, candidates]) => candidates)
    const dayHasInterviewsVariable = `committee_day_used_${dayIndex}`
    trackWhetherAnyInterviewIsScheduled(model, dayHasInterviewsVariable, assignments, countSelections(assignments))

    model.constraints.push(
      `committee_day_start_bound_${dayIndex}: ${startVariable} - ${maximumSpanMinutes} ${dayHasInterviewsVariable} <= 0`,
      `committee_day_end_bound_${dayIndex}: ${endVariable} - ${maximumSpanMinutes} ${dayHasInterviewsVariable} <= 0`
    )

    for (const [slotIndex, [slot, candidates]] of daySlots.entries()) {
      const slotHasInterviewsVariable = `committee_slot_used_${dayIndex}_${slotIndex}`
      trackWhetherAnyInterviewIsScheduled(model, slotHasInterviewsVariable, candidates, slot.blockIdByRoom.size)

      const startMinutes = differenceInMilliseconds(slot.startsAt, earliestSlotStart) / minutesToMilliseconds(1)
      const endMinutes = differenceInMilliseconds(slot.endsAt, earliestSlotStart) / minutesToMilliseconds(1)

      // We make the span cover this slot only if someone interviews in it. For an empty slot we allow the start to move
      // by up to the whole day's length and the end to go back to zero. Otherwise opening a room at 09:00 would make
      // the committee's day start at 09:00 even if its first applicant comes in at 11:00.
      model.constraints.push(
        `committee_start_${dayIndex}_${slotIndex}: ${startVariable} + ${maximumSpanMinutes} ${slotHasInterviewsVariable} <= ${startMinutes + maximumSpanMinutes}`,
        `committee_end_${dayIndex}_${slotIndex}: ${endVariable} - ${endMinutes} ${slotHasInterviewsVariable} >= 0`
      )
    }

    spans.push(`+ ${endVariable} - ${startVariable}`)
  }

  return spans.join(" ")
}

async function createSolver(model: MatchingModel, startedAt: number) {
  solverPromise ??= loadHighs()
  const solver = await solverPromise

  return function solve(objective: string, direction: "Maximize" | "Minimize", passName: string) {
    const elapsedSeconds = (performance.now() - startedAt) / 1_000
    const remainingSeconds = MATCHING_TIME_LIMIT_SECONDS - elapsedSeconds

    if (remainingSeconds <= 0) {
      throw new ResourceExhaustedError("Interview matching exceeded its time limit")
    }

    // We send HiGHS the current constraints with the new objective each time. Once we have added a bound for an earlier
    // priority, every later solve has to respect it, even if it picks completely different bookings.
    const problem = [
      direction,
      `objective: ${objective}`,
      "Subject To",
      ...model.constraints,
      "Binaries",
      ...model.binaryVariables,
      "End",
    ].join("\n")

    const solution = solver.solve(problem, {
      output_flag: false,
      mip_rel_gap: 0,
      mip_abs_gap: 0,
      time_limit: remainingSeconds,
    })

    // We need a proven optimum before we can use this pass's result as a requirement for the next one. A schedule found
    // just before a timeout could still leave out someone we had room to interview.
    if (solution.Status !== "Optimal") {
      throw new IllegalStateError(`${passName} failed with solver status ${solution.Status}`)
    }

    return solution
  }
}

function isAssigned(solution: LegacyHighsSolution, candidate: CandidateAssignment) {
  const column = solution.Columns[candidate.variableName]

  return "Primal" in column && column.Primal >= 0.5
}

/**
 * We use the same time preferences when we generate a draft and when we check it for publication. A Monday morning
 * interview might look fine when we generate the draft on Friday. If we wait until Sunday night to publish it, we need
 * to judge that same booking against the preparation time the applicant will actually get.
 */
export function getInterviewPreferencePenalties(
  interview: CommitteeApplicationInterviewAvailability,
  publicationReferenceTime: Date
) {
  // We measure the elapsed time from publication, so crossing midnight or a daylight saving change still gives us the
  // actual hours of notice. We score past interviews as having zero notice when checking an existing draft. When
  // generating a new schedule we already exclude those slots from the candidates.
  const noticeMilliseconds = Math.max(0, differenceInMilliseconds(interview.startsAt, publicationReferenceTime))
  const noticeThreshold = hoursToMilliseconds(24)
  const decayScale = hoursToMilliseconds(12)

  if (noticeMilliseconds < noticeThreshold) {
    // We want an extra hour to matter most to the applicant who has the least time to prepare. We use an exponential
    // curve with a 12-hour decay scale, normalized to 1 at publication and 0 at 24 hours. We use expm1 so we can still
    // measure a small penalty accurately just before the cutoff.
    //
    // If we publish on Sunday at 23:00, Monday at 09:00 has a penalty of about 0.346 and Monday at 17:00 about 0.102.
    // We give both slots a noon penalty of zero so moving the morning interview closer to noon is only worthwhile here
    // for the extra preparation time it gives the applicant.
    return {
      shortNoticePenalty:
        Math.expm1((noticeThreshold - noticeMilliseconds) / decayScale) / Math.expm1(noticeThreshold / decayScale),
      clusteringPenalty: 0,
    }
  }

  // Once we can give the applicant a full day's notice, we prefer daytime interviews. We measure how close any part of
  // the interview comes to 12:00 UTC (13:00 in Oslo in winter, 14:00 in summer). An 11:45-12:15 UTC interview already
  // includes noon, so its penalty is zero. For other slots we use the distance from the nearer end of the interview,
  // expressed as a fraction of 12 hours.
  const noon = addHours(startOfDay(interview.startsAt, { in: tz("UTC") }), 12)
  const distanceFromNoon = Math.max(
    0,
    differenceInMilliseconds(noon, interview.endsAt),
    differenceInMilliseconds(interview.startsAt, noon)
  )

  return {
    shortNoticePenalty: 0,
    clusteringPenalty: distanceFromNoon / decayScale,
  }
}

/**
 * We compare the reviewed draft with a freshly matched schedule before publication. Two equally good schedules might
 * use different rooms, so we compare what matters to applicants and committees across the five priorities. This lets us
 * publish the draft people reviewed when it still achieves the same results.
 */
export function getInterviewScheduleScore(
  input: CommitteeApplicationInterviewMatchingInput,
  interviews: CommitteeApplicationInterviewAssignment[]
) {
  const selections = new Map(input.groupSelections.map((selection) => [selection.id, selection]))
  const applicantIds = new Set<string>()
  const committeeDays = new Map<string, { startsAt: Date; endsAt: Date }>()
  let shortNoticePenalty = 0
  let clusteringPenalty = 0

  for (const interview of interviews) {
    const selection = selections.get(interview.groupSelectionId)

    if (selection === undefined) {
      throw new Error("An interview references an unknown application selection")
    }

    applicantIds.add(selection.applicationId)

    const penalties = getInterviewPreferencePenalties(interview, input.publicationReferenceTime)
    shortNoticePenalty += penalties.shortNoticePenalty
    clusteringPenalty += penalties.clusteringPenalty

    const day = formatDate(interview.startsAt, "yyyy-MM-dd", INTERVIEW_DATE_CONTEXT)
    const committeeDayKey = JSON.stringify([interview.applicationGroupId, day])
    const committeeDay = committeeDays.get(committeeDayKey)

    if (committeeDay === undefined) {
      committeeDays.set(committeeDayKey, { startsAt: interview.startsAt, endsAt: interview.endsAt })
    } else {
      if (isBefore(interview.startsAt, committeeDay.startsAt)) {
        committeeDay.startsAt = interview.startsAt
      }

      if (isAfter(interview.endsAt, committeeDay.endsAt)) {
        committeeDay.endsAt = interview.endsAt
      }
    }
  }

  const committeeSpanMilliseconds = [...committeeDays.values()].reduce(
    (total, day) => total + differenceInMilliseconds(day.endsAt, day.startsAt),
    0
  )

  return {
    interviewCount: interviews.length,
    applicantCount: applicantIds.size,
    shortNoticePenalty,
    clusteringPenalty,
    committeeSpanMilliseconds,
  }
}

// We give each scheduled interview one point, then deduct a share of its time penalties. We divide by the number of
// possible assignments, including each room choice. For example, if the same interview fits in two rooms, both choices
// contribute to the denominator even though only the chosen room contributes to the returned score.
function preferenceScore(candidate: CandidateAssignment, candidateCount: number) {
  const { clusteringPenalty, shortNoticePenalty } = candidate.slot.penalties
  const weight = 1 / candidateCount

  return 1 - weight * (clusteringPenalty + shortNoticePenalty)
}

function penaltyExpression(candidates: CandidateAssignment[], penaltyName: keyof InterviewSlot["penalties"]) {
  const terms: string[] = []

  for (const candidate of candidates) {
    const penalty = candidate.slot.penalties[penaltyName]

    if (penalty > 0) {
      terms.push(`${penalty} ${candidate.variableName}`)
    }
  }

  return terms.join(" + ")
}

function getMatchingResult(
  solution: LegacyHighsSolution,
  candidates: CandidateAssignment[],
  maximumInterviewCount: number,
  maximumApplicantCoverage: number
): CommitteeApplicationInterviewMatchingResult {
  const assignments = candidates.filter((candidate) => isAssigned(solution, candidate))
  const scheduledApplicationIds = new Set(assignments.map((candidate) => candidate.applicationId))

  if (assignments.length !== maximumInterviewCount) {
    throw new IllegalStateError(
      `Interview matching returned ${assignments.length} interviews instead of the maximum ${maximumInterviewCount}`
    )
  }

  if (scheduledApplicationIds.size !== maximumApplicantCoverage) {
    throw new IllegalStateError(
      `Interview matching served ${scheduledApplicationIds.size} applicants instead of the maximum ${maximumApplicantCoverage}`
    )
  }

  // We promised callers the preference score of the returned interviews. By this point the solver's objective is in
  // minutes, and grouping may have changed which interviews were chosen. We score the final bookings here.
  const objectiveValue = assignments.reduce(
    (total, candidate) => total + preferenceScore(candidate, candidates.length),
    0
  )
  const interviews = assignments.map((candidate) => ({
    groupSelectionId: candidate.groupSelectionId,
    applicationGroupId: candidate.slot.applicationGroupId,
    interviewBlockId: candidate.interviewBlockId,
    startsAt: toDate(candidate.slot.startsAt),
    endsAt: toDate(candidate.slot.endsAt),
  }))

  return {
    objectiveValue,
    interviews,
  }
}

/**
 * We first work out which interviews can fit together. Then we ask HiGHS how many we can fit, how many different
 * applicants we can reach at that count, and which times give them enough notice and good daytime slots. We leave
 * committee grouping until last so we only close gaps where the applicant priorities allow it.
 */
export async function matchCommitteeApplicationInterviews(
  input: CommitteeApplicationInterviewMatchingInput
): Promise<CommitteeApplicationInterviewMatchingResult> {
  const startedAt = performance.now()
  const data = CommitteeApplicationInterviewMatchingInputSchema.parse(input)
  const candidates = getCandidateAssignments(data)

  if (candidates.length === 0) {
    return {
      objectiveValue: 0,
      interviews: [],
    }
  }

  const candidatesBySlot = Map.groupBy(candidates, (candidate) => candidate.slot)
  const { model, applicantCoverageVariables } = buildMatchingModel(candidates, candidatesBySlot)
  const solve = await createSolver(model, startedAt)

  // We first ask how many interviews we can fit, regardless of who gets them or how convenient the times are. If the
  // answer is 69, every later schedule has to contain exactly 69 interviews. We can still move all 69 bookings around.
  // We round here because the sum of binary choices is a whole number, even though HiGHS reports the result as a
  // floating-point value.
  const interviewCountExpression = assignmentSum(candidates)
  const countSolution = solve(interviewCountExpression, "Maximize", "Interview count maximization")
  const maximumInterviewCount = Math.round(countSolution.ObjectiveValue)
  model.constraints.push(`interview_count: ${interviewCountExpression} = ${maximumInterviewCount}`)

  // We now have room to choose who gets those interviews. If Brage can take two interviews but André would get none, we
  // prefer to give each of them one where possible. Once we know how many people we can reach, we keep that count too,
  // so a better interview time can't come at the expense of reaching fewer applicants.
  const coverageExpression = applicantCoverageVariables.join(" + ")
  const coverageSolution = solve(coverageExpression, "Maximize", "Applicant coverage maximization")
  const maximumApplicantCoverage = Math.round(coverageSolution.ObjectiveValue)
  model.constraints.push(`applicant_coverage: ${coverageExpression} = ${maximumApplicantCoverage}`)

  // We may need some short-notice interviews to reach those two counts. We keep those interviews available and look for
  // the smallest total preparation-time penalty. We use the unscaled penalties here so that adding more room choices
  // doesn't change how much rounding error we allow. If every slot gives at least 24 hours' notice, every schedule
  // already has a penalty of zero and we can skip this solve.
  const shortNotice = penaltyExpression(candidates, "shortNoticePenalty")

  if (shortNotice.length > 0) {
    const solution = solve(shortNotice, "Minimize", "Short-notice penalty minimization")
    const maximumPenalty = solution.ObjectiveValue + COMMITTEE_APPLICATION_INTERVIEW_PREFERENCE_TOLERANCE
    model.constraints.push(`short_notice_penalty: ${shortNotice} <= ${maximumPenalty}`)
  }

  // We can now favor interviews closer to noon. The preference score includes both time penalties, but the previous
  // pass has already bounded the short-notice part. This lets us improve daytime placement while keeping the
  // preparation time we secured for applicants, within the rounding allowance.
  const preferenceTerms = candidates.map((candidate) => {
    const score = preferenceScore(candidate, candidates.length)
    const sign = score < 0 ? "-" : "+"

    return `${sign} ${Math.abs(score)} ${candidate.variableName}`
  })

  const preferenceSolution = solve(preferenceTerms.join(" "), "Maximize", "Interview matching")

  // We want the final pass to be able to pick different interviews with equally good times. We therefore take the noon
  // penalty from the bookings HiGHS chose and carry that total forward as a bound. The combined score above also
  // includes short notice, which already has its own bound.
  const noonPenalty = penaltyExpression(candidates, "clusteringPenalty")

  if (noonPenalty.length > 0) {
    const preferredAssignments = candidates.filter((candidate) => isAssigned(preferenceSolution, candidate))
    const optimalPenalty = preferredAssignments.reduce(
      (total, candidate) => total + candidate.slot.penalties.clusteringPenalty,
      0
    )
    const maximumPenalty = optimalPenalty + COMMITTEE_APPLICATION_INTERVIEW_PREFERENCE_TOLERANCE

    model.constraints.push(`noon_penalty: ${noonPenalty} <= ${maximumPenalty}`)
  }

  // We have now settled the applicant priorities. Among the schedules that satisfy them, we choose the one that takes
  // up the least total time across the committees' days. These are the bookings we return.
  const committeeDaySpans = addCommitteeDaySpans(model, candidatesBySlot)

  const groupedSolution = solve(committeeDaySpans, "Minimize", "Interview grouping")

  return getMatchingResult(groupedSolution, candidates, maximumInterviewCount, maximumApplicantCoverage)
}
