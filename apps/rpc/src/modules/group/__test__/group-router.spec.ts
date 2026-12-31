import type { DBHandle } from "@dotkomonline/db"
import type { TRPCContext } from "../../../trpc"
import { CommitteeGroupSlug } from "../../authorization-service"
import type { GroupMember } from "../group"
import { groupRouter } from "../group-router"

function makeMember(overrides: Partial<GroupMember> = {}): GroupMember {
  return {
    id: "user-1",
    username: "leader",
    name: "Leader",
    email: null,
    imageUrl: "https://example.com/leader.jpg",
    biography: null,
    phone: null,
    gender: "UNKNOWN",
    dietaryRestrictions: null,
    ntnuUsername: null,
    flags: [],
    workspaceUserId: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    privacyPermissionsId: null,
    notificationPermissionsId: null,
    memberships: [],
    groupMemberships: [],
    ...overrides,
  }
}

describe("group router service forwarding", () => {
  it("routes anonymous non-Hovedstyret getMembers to findLeadersBySlug", async () => {
    const txHandle = {} as DBHandle
    const groupService = {
      findLeadersBySlug: vi.fn().mockResolvedValue(new Map()),
      findMembersBySlug: vi.fn(),
      getMember: vi.fn(),
    }

    const ctx = {
      principal: null,
      prisma: {
        $transaction: vi.fn(async (fn: (handle: DBHandle) => Promise<unknown>) => await fn(txHandle)),
      },
      groupService,
      addAuthorizationGuard: vi.fn(),
    } as unknown as TRPCContext

    const caller = groupRouter.createCaller(ctx)

    await caller.getMembers(CommitteeGroupSlug.DOTKOM)

    expect(groupService.findLeadersBySlug).toHaveBeenCalledWith(ctx.prisma, CommitteeGroupSlug.DOTKOM)
    expect(groupService.findMembersBySlug).not.toHaveBeenCalled()
  })

  it("routes anonymous Hovedstyret getMembers to findMembersBySlug", async () => {
    const txHandle = {} as DBHandle
    const groupService = {
      findLeadersBySlug: vi.fn(),
      findMembersBySlug: vi.fn().mockResolvedValue(new Map()),
      getMember: vi.fn(),
    }

    const ctx = {
      principal: null,
      prisma: {
        $transaction: vi.fn(async (fn: (handle: DBHandle) => Promise<unknown>) => await fn(txHandle)),
      },
      groupService,
      addAuthorizationGuard: vi.fn(),
    } as unknown as TRPCContext

    const caller = groupRouter.createCaller(ctx)

    await caller.getMembers(CommitteeGroupSlug.HOVEDSTYRET)

    expect(groupService.findMembersBySlug).toHaveBeenCalledWith(ctx.prisma, CommitteeGroupSlug.HOVEDSTYRET)
    expect(groupService.findLeadersBySlug).not.toHaveBeenCalled()
  })

  it("strips member image urls from anonymous getMembers responses", async () => {
    const txHandle = {} as DBHandle
    const leader = makeMember()
    const groupService = {
      findLeadersBySlug: vi.fn().mockResolvedValue(new Map([[leader.id, leader]])),
      findMembersBySlug: vi.fn(),
      getMember: vi.fn(),
    }

    const ctx = {
      principal: null,
      prisma: {
        $transaction: vi.fn(async (fn: (handle: DBHandle) => Promise<unknown>) => await fn(txHandle)),
      },
      groupService,
      addAuthorizationGuard: vi.fn(),
    } as unknown as TRPCContext

    const caller = groupRouter.createCaller(ctx)
    const members = await caller.getMembers(CommitteeGroupSlug.DOTKOM)

    expect(members.get(leader.id)?.imageUrl).toBeNull()
    expect(members.get(leader.id)?.name).toBe(leader.name)
  })

  it("strips member image urls from anonymous Hovedstyret getMembers responses", async () => {
    const txHandle = {} as DBHandle
    const member = makeMember({ id: "user-2", username: "hs-member" })
    const groupService = {
      findLeadersBySlug: vi.fn(),
      findMembersBySlug: vi.fn().mockResolvedValue(new Map([[member.id, member]])),
      getMember: vi.fn(),
    }

    const ctx = {
      principal: null,
      prisma: {
        $transaction: vi.fn(async (fn: (handle: DBHandle) => Promise<unknown>) => await fn(txHandle)),
      },
      groupService,
      addAuthorizationGuard: vi.fn(),
    } as unknown as TRPCContext

    const caller = groupRouter.createCaller(ctx)
    const members = await caller.getMembers(CommitteeGroupSlug.HOVEDSTYRET)

    expect(members.get(member.id)?.imageUrl).toBeNull()
  })

  it("keeps member image urls for authenticated getMembers responses", async () => {
    const txHandle = {} as DBHandle
    const member = makeMember()
    const groupService = {
      findLeadersBySlug: vi.fn(),
      findMembersBySlug: vi.fn().mockResolvedValue(new Map([[member.id, member]])),
      getMember: vi.fn(),
    }

    const ctx = {
      principal: {
        subject: "user-1",
        affiliations: new Map(),
      },
      prisma: {
        $transaction: vi.fn(async (fn: (handle: DBHandle) => Promise<unknown>) => await fn(txHandle)),
      },
      groupService,
      addAuthorizationGuard: vi.fn(),
    } as unknown as TRPCContext

    const caller = groupRouter.createCaller(ctx)
    const members = await caller.getMembers(CommitteeGroupSlug.DOTKOM)

    expect(members.get(member.id)?.imageUrl).toBe(member.imageUrl)
  })

  it("passes through group and user ids to getMember", async () => {
    const txHandle = {} as DBHandle
    const groupService = {
      findMembersBySlug: vi.fn(),
      getMember: vi.fn().mockResolvedValue({}),
    }

    const ctx = {
      principal: {
        subject: "user-1",
        affiliations: new Map(),
      },
      prisma: {
        $transaction: vi.fn(async (fn: (handle: DBHandle) => Promise<unknown>) => await fn(txHandle)),
      },
      groupService,
      addAuthorizationGuard: vi.fn(),
    } as unknown as TRPCContext

    const caller = groupRouter.createCaller(ctx)

    await caller.getMember({ groupId: CommitteeGroupSlug.DOTKOM, userId: "user-1" })

    expect(groupService.getMember).toHaveBeenCalledWith(ctx.prisma, CommitteeGroupSlug.DOTKOM, "user-1")
  })
})
