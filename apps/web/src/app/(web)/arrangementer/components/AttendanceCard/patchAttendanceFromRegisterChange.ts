import type {
  Attendance,
  AttendanceView,
  BulkRegisterChangeEvent,
  RegisterChangeEvent,
} from "@dotkomonline/rpc/attendance"

interface RegisterChangePatch {
  status: BulkRegisterChangeEvent["status"]
  attendee: BulkRegisterChangeEvent["attendee"] | RegisterChangeEvent["attendee"]
  poolOccupancies?: BulkRegisterChangeEvent["poolOccupancies"]
  registeredAttendeeCount?: number
}

export function patchAttendanceFromRegisterChange(
  attendance: Attendance | undefined,
  update: Pick<RegisterChangeEvent, "status" | "attendee">
): Attendance | undefined
export function patchAttendanceFromRegisterChange(
  attendance: AttendanceView | undefined,
  update: Pick<BulkRegisterChangeEvent, "status" | "attendee" | "poolOccupancies" | "registeredAttendeeCount">
): AttendanceView | undefined

export function patchAttendanceFromRegisterChange(
  attendance: AttendanceView | Attendance | undefined,
  { status, attendee, poolOccupancies, registeredAttendeeCount }: RegisterChangePatch
): AttendanceView | Attendance | undefined {
  if (attendance === undefined) {
    return attendance
  }

  if (attendee === null) {
    return {
      ...attendance,
      ...(poolOccupancies !== undefined ? { poolOccupancies } : {}),
      ...(registeredAttendeeCount !== undefined ? { registeredAttendeeCount } : {}),
    }
  }

  if (status === "deregistered") {
    return {
      ...attendance,
      attendees: attendance.attendees.filter((existingAttendee) => existingAttendee.id !== attendee.id),
    }
  }

  const attendeeExists = attendance.attendees.some((existingAttendee) => existingAttendee.id === attendee.id)

  if (attendeeExists) {
    return {
      ...attendance,
      attendees: attendance.attendees.map((existingAttendee) => {
        if (existingAttendee.id === attendee.id) {
          return attendee
        }

        return existingAttendee
      }),
    }
  }

  return {
    ...attendance,
    attendees: [...attendance.attendees, attendee],
  }
}
