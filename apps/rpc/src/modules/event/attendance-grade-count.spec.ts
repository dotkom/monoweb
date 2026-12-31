import { countAttendeesByGrade } from "./attendance"

describe("countAttendeesByGrade", () => {
  it("counts attendees with a grade and skips missing grades", () => {
    expect(
      countAttendeesByGrade([
        { userGrade: 1 },
        { userGrade: 3 },
        { userGrade: 1 },
        { userGrade: null },
        { userGrade: 3 },
        { userGrade: 3 },
      ])
    ).toEqual([
      { grade: 1, count: 2 },
      { grade: 3, count: 3 },
    ])
  })

  it("returns an empty list when no attendee has a grade", () => {
    expect(countAttendeesByGrade([{ userGrade: null }, { userGrade: null }])).toEqual([])
  })
})
