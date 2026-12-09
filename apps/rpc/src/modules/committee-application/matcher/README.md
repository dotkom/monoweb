# Committee application interview matching

We assign applicants to interview times for the committees they have applied to. We use these goals in order of priority.

1. Schedule as many interviews as possible.
2. Give as many applicants as possible at least one interview.
3. Give applicants more preparation time for interviews within 24 hours of publication.
4. Prefer times close to noon for interviews with at least 24 hours’ notice.
5. Group each committee’s interviews into compact sessions.

## A more technical overview

We transform the interview matching problem into a mixed-integer linear program (MILP). A MILP has linear constraints
and a linear objective. It can combine integer variables ($`x \in \mathbb{Z}`$) and continuous variables
($`x \in \mathbb{R}`$). A binary variable is an integer variable restricted to two values ($`x \in \{0, 1\}`$).

For the first four priorities written above, we can model the choice of which interviews to schedule as a binary integer
linear program (BILP), a special case of MILP in which every decision variable is binary. For example, should Brage
interview with Dotkom in room A at 10:00? We use one variable for that possible booking. A value of 1 schedules it. A
value of 0 leaves it out.

The final grouping pass adds continuous variables for the start and end of each committee’s interview day. HiGHS
minimizes the sum of those daily spans, measured from the start of the first interview to the end of the last.

## Turning availability into possible interviews

Each committee's interview blocks are split into 20- or 30-minute slots. Any leftover time shorter than an interview is
discarded. If Dotkom has three rooms at 12:00, three interviews can happen at once. Duplicate blocks for the same room
still give the committee just one room to use.

A slot must start at or after publication and fit completely inside the applicant’s availability. Availability from
09:00–09:15 and 09:15–09:30 can cover one 30-minute interview.

## Rules every schedule must satisfy

- A committee can use each room for one interview at a time, even when its interview blocks start at different times.
- An applicant can have at most one interview with each selected committee.
- An applicant needs at least 15 minutes between interviews. An interview ending at 10:20 can be followed by another
  starting at 10:35.

## Why we solve more than once

We run the matcher with one goal at a time. Each pass can rearrange the bookings as long as it preserves what the
earlier passes achieved.

### (1) Maximize possible interview count

This pass finds how many interviews we can fit in one schedule. Each time we fit an applicant into a room and time slot
for a committee they applied to, that counts as one interview.

You can think of it like booking appointments in a calendar. If Brage can meet Dotkom at three different times, we can
pick any one of them. That gives us one booking. If we can also fit in a meeting with another committee he applied to,
that gives us two. For this pass, that counts the same as two applicants getting one meeting each.

### (2) Maximize applicant coverage

From the previous pass, we know how many interviews we can fit in one schedule. Now we try to balance the interviews so
as many applicants as possible get at least one interview. If Brage can have two interviews but André will have none
with outcome A, we prefer outcome B where both Brage and André get one interview.

In Online, every committee wants to interview every applicant. When there is no feasible booking, the committee will
reach out to the applicant and find another time that works. We prioritize giving each applicant at least one booking
even if that leaves more people for a committee to contact.

### (3) Give applicants time to prepare

Interviews within 24 hours of publication carry a short-notice penalty. The less notice applicants get, the more it
matters to give them an extra hour. We look at the total penalty across the schedule. For example, if we publish late
on Sunday, Monday morning’s interviews give applicants much less time to prepare than Monday evening’s interviews.
Once applicants have 24 hours’ notice, extra preparation time carries no further benefit.

### (4) Prefer times close to noon

For interviews with enough notice, we prefer slots close to 12:00 UTC (13:00 in Oslo in winter and 14:00 in summer).
Daytime interviews are more comfortable for applicants and committees, and choosing times near noon makes consecutive
interviews more likely.

### (5) Group committee interviews

Two equally preferred schedules can leave a committee with different gaps between interviews. We minimize the total
time from each committee’s first interview to its last on each day, across all its rooms. For example, two consecutive
30-minute interviews take an hour of the committee’s day. A half-hour gap stretches the same session to 90 minutes.
Gaps can remain when closing them would cost an earlier priority. Schedules with the same total span may use different
numbers of days.

In practice this might never change anything in production, but when testing, I found that this does make a small
difference for very large schedules. We prioritize good results over runtime as the matcher would usually run twice a
year.

## Summary

If 69 interviews can serve 40 applicants or 42 applicants, we require 42 applicants before optimizing times. If all
69 can then receive at least 24 hours’ notice, the remaining passes choose noon placement and compact sessions. When
some short-notice interviews are necessary to reach 69 and serve 42 applicants, we push them later where possible
before considering noon or grouping.

The [interview matcher](./committee-application-interview-matching.ts) implements these priorities and provides the
scoring rules used during the publication check.

## Further reading

- For an introduction to decision variables, constraints, and objectives, start with Google's
  [worked example of a linear program](https://developers.google.com/optimization/lp/lp_example).
- To see how a yes-or-no variable represents a possible booking, see how Google uses one variable for each
  worker and task pair in its [assignment problem example](https://developers.google.com/optimization/assignment/assignment_example).
- For the reasoning behind our sequence of passes, Gurobi explains how a solver preserves higher-priority goals in its
  [guide to hierarchical objectives](https://docs.gurobi.com/projects/optimizer/en/current/features/multiobjective.html).
- For details on how we store submissions and publish each committee’s applicant list, see the
  [committee application encryption guide](../ENCRYPTION.md).
