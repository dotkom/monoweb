# Committee application encryption

## What we encrypt

We encrypt the whole submission together, including the applicant's Onlineweb user ID, about-me text, study year,
committee choices and ranks, availability, and the exact times they submitted and edited the application.

For each interview, we encrypt which committee the applicant will meet, which room block they were assigned, and
when the interview starts and ends. We also encrypt the user ID of each interviewer who signs up. When a committee
organizer publishes the schedule, we save an encrypted list of application IDs for each committee.

The period settings, committee organizer IDs, participating committees, and offered rooms and times are visible in
PostgreSQL. Each choice also has an ID that links the application to its interview and signups. From those rows you
can see how many choices an applicant made, which choices got an interview, and how many interviewers signed up.
The application row also records the hour it came in, rounded down to the nearest UTC hour.

## How it works

In the `monoweb-rpc` Doppler project, dev uses `COMMITTEE_APPLICATION_ENCRYPTION_ROOT_KEY` for both the RPC and
its fixture commands. Production uses `COMMITTEE_APPLICATION_ENCRYPTION_KMS_KEY_ARN` to select the AWS KMS key.

Each application period stores an encrypted key. The repository creates one encryption service for the period
and reuses it for every record in the batch. When an applicant views or edits their submission, the application
service checks the user ID in the decrypted submission.

PostgreSQL uses lookup tokens to enforce uniqueness. For example, the same user gets the same owner token within
one period, so a second submission would repeat the token and violate the unique constraint. The repository also
creates tokens for room slots and interviewer signups to prevent double bookings and duplicate signups.

The field schemas and lookup inputs are defined in [committee-application-repository.ts](./committee-application-repository.ts).
Key management and field encryption are shared across RPC modules. [RPC encryption service](../encryption/README.md)
