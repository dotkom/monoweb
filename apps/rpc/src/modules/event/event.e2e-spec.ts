import type { EventWrite } from "./event"
import type { GroupWrite } from "../group/group"
import { faker } from "@faker-js/faker"
import { describe, expect, it } from "vitest"
import { CommitteeGroupSlug } from "../authorization-service"
import { core, dbClient } from "../../../vitest-integration.setup"
import { FailedPreconditionError, InvalidArgumentError } from "../../error"

// biome-ignore lint/suspicious/noExportsInTest: used in another spec
export function getMockGroup(input: Partial<GroupWrite> = {}): GroupWrite {
  return {
    type: "COMMITTEE",
    abbreviation: "Dotkom",
    name: "Drift- og utviklingskomiteen",
    description: faker.lorem.paragraphs(3),
    contactUrl: faker.internet.url(),
    email: faker.internet.email(),
    slackUrl: faker.internet.url(),
    imageUrl: faker.image.url(),
    deactivatedAt: null,
    workspaceGroupId: null,
    memberVisibility: "ALL_MEMBERS",
    slug: CommitteeGroupSlug.DOTKOM,
    showLeaderAsContact: false,
    recruitmentMethod: "AUTUMN_APPLICATION",
    preferredDisplayName: "ABBREVIATION",
    ...input,
  }
}

// biome-ignore lint/suspicious/noExportsInTest: used in another spec
export function getMockEvent(input: Partial<EventWrite> = {}): EventWrite {
  return {
    status: "PUBLIC",
    type: "SOCIAL",
    visibility: "PUBLIC",
    title: faker.lorem.sentence(1),
    start: faker.date.future(),
    end: faker.date.future(),
    description: faker.lorem.paragraphs(3),
    imageUrl: faker.image.url(),
    contestId: null,
    locationTitle: faker.location.city(),
    locationAddress: faker.location.streetAddress(),
    locationLink: null,
    markForMissedAttendance: true,
    ...input,
  }
}

describe("event integration tests", () => {
  it("should create a new event", async () => {
    const mock = getMockEvent()
    const event = await core.eventService.createEvent(dbClient, mock)
    expect(event.title).toBe(mock.title)
    expect(event.companies).toHaveLength(0)
    expect(event.hostingGroups).toHaveLength(0)
    expect(event.attendanceId).toBeNull()
  })

  it("should update event organizers by diffing organizers", async () => {
    const event = await core.eventService.createEvent(dbClient, getMockEvent())
    const group = await core.groupService.create(dbClient, getMockGroup())
    const updated = await core.eventService.updateEventOrganizers(dbClient, event.id, new Set([group.slug]), new Set())
    expect(updated.hostingGroups).toHaveLength(1)
    // Updating with new ones and removing some
    const group2 = await core.groupService.create(
      dbClient,
      getMockGroup({
        slug: CommitteeGroupSlug.FAGKOM,
        abbreviation: CommitteeGroupSlug.FAGKOM,
        name: "Fag- og kurskomiteen",
      })
    )
    const updated2 = await core.eventService.updateEventOrganizers(
      dbClient,
      updated.id,
      new Set([group2.slug]),
      new Set()
    )
    expect(updated2.hostingGroups).toHaveLength(1)
    expect(updated2.hostingGroups).not.toContainEqual(
      expect.objectContaining({
        slug: group.slug,
      })
    )
  })

  it("should reject organizers without a committee", async () => {
    const event = await core.eventService.createEvent(dbClient, getMockEvent())
    const interestGroup = await core.groupService.create(
      dbClient,
      getMockGroup({
        slug: "faxeordenen",
        type: "INTEREST_GROUP",
        abbreviation: "Faxeordenen",
        name: "Faxeordenen",
      })
    )

    await expect(
      core.eventService.updateEventOrganizers(dbClient, event.id, new Set([interestGroup.slug]), new Set())
    ).rejects.toThrow(InvalidArgumentError)

    await expect(core.eventService.updateEventOrganizers(dbClient, event.id, new Set(), new Set())).rejects.toThrow(
      InvalidArgumentError
    )
  })

  it("should find events by various filter criteria", async () => {
    const eventObject = await core.eventService.createEvent(dbClient, getMockEvent())
    const group = await core.groupService.create(dbClient, getMockGroup())
    const event = await core.eventService.updateEventOrganizers(
      dbClient,
      eventObject.id,
      new Set([group.slug]),
      new Set()
    )
    // It finds events by a search term
    {
      const events = await core.eventService.findEvents(dbClient, {
        bySearchTerm: event.title.substring(0, 5),
        byId: [],
        byStartDate: { min: null, max: null },
        byOrganizingCompany: [],
        byOrganizingGroup: [],
      })
      expect(events).toHaveLength(1)
    }
    // It finds events by an organizing group
    {
      const events = await core.eventService.findEvents(dbClient, {
        bySearchTerm: null,
        byId: [],
        byStartDate: { min: null, max: null },
        byOrganizingCompany: [],
        byOrganizingGroup: [group.slug],
      })
      expect(events).toHaveLength(1)
    }
    // It finds events by a specific id
    {
      const events = await core.eventService.findEvents(dbClient, {
        bySearchTerm: null,
        byId: [event.id],
        byStartDate: { min: null, max: null },
        byOrganizingCompany: [],
        byOrganizingGroup: [],
      })
      expect(events).toHaveLength(1)
    }
  })

  it("should exclude committee-only events by default", async () => {
    const committeeOnlyEvent = await core.eventService.createEvent(
      dbClient,
      getMockEvent({ visibility: "COMMITTEE_ONLY" })
    )

    const defaultEvents = await core.eventService.findEvents(dbClient, {
      byId: [committeeOnlyEvent.id],
    })
    expect(defaultEvents).toHaveLength(0)

    const committeeEvents = await core.eventService.findEvents(dbClient, {
      byId: [committeeOnlyEvent.id],
      excludingVisibility: [],
    })
    expect(committeeEvents).toHaveLength(1)
  })

  it("should include authenticated events when only committee events are excluded", async () => {
    const authenticatedEvent = await core.eventService.createEvent(
      dbClient,
      getMockEvent({ visibility: "AUTHENTICATED" })
    )

    const defaultEvents = await core.eventService.findEvents(dbClient, {
      byId: [authenticatedEvent.id],
    })
    expect(defaultEvents).toHaveLength(0)

    const authenticatedEvents = await core.eventService.findEvents(dbClient, {
      byId: [authenticatedEvent.id],
      excludingVisibility: ["COMMITTEE_ONLY"],
    })
    expect(authenticatedEvents).toHaveLength(1)
  })

  it("should prevent assigning itself as a parent event", async () => {
    const event = await core.eventService.createEvent(dbClient, getMockEvent())
    await expect(core.eventService.updateEventParent(dbClient, event.id, event.id)).rejects.toThrow(
      FailedPreconditionError
    )
  })

  it("should prevent cyclic event relationships", async () => {
    const event1 = await core.eventService.createEvent(dbClient, getMockEvent())
    const event2 = await core.eventService.createEvent(dbClient, getMockEvent())

    // It is legal to set event1 as a parent of event2
    await expect(core.eventService.updateEventParent(dbClient, event2.id, event1.id)).resolves.toBeDefined()

    // But it should now be illegal to set event2 as a parent of event1
    await expect(core.eventService.updateEventParent(dbClient, event1.id, event2.id)).rejects.toThrow(
      FailedPreconditionError
    )
  })

  it("should ban nesting more than one level deep", async () => {
    const event1 = await core.eventService.createEvent(dbClient, getMockEvent())
    const event2 = await core.eventService.createEvent(dbClient, getMockEvent())
    const event3 = await core.eventService.createEvent(dbClient, getMockEvent())

    // It is legal to set event1 as a parent of event2
    await expect(core.eventService.updateEventParent(dbClient, event2.id, event1.id)).resolves.toBeDefined()

    // It is not legal to set event2 as a parent of event3, as event2 already has a parent
    await expect(core.eventService.updateEventParent(dbClient, event3.id, event2.id)).rejects.toThrowError(
      FailedPreconditionError
    )
  })

  it("should prevent assigning a parent to an event that already has children", async () => {
    const parentEvent = await core.eventService.createEvent(dbClient, getMockEvent())
    const childEvent = await core.eventService.createEvent(dbClient, getMockEvent())
    const otherEvent = await core.eventService.createEvent(dbClient, getMockEvent())

    await expect(core.eventService.updateEventParent(dbClient, childEvent.id, parentEvent.id)).resolves.toBeDefined()

    await expect(core.eventService.updateEventParent(dbClient, parentEvent.id, otherEvent.id)).rejects.toThrow(
      FailedPreconditionError
    )
  })
})
