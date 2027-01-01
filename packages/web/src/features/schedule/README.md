# schedule

The rules this desktop starts work by on its own, as the desktop last said them. No screen: the Backlog draws them under
"Starts by itself" and "Repeats" (`features/waiting`), and the Send sheet writes them.

**Owns** (`store.ts`, written only by `actions.ts`): `schedules`, the host's `schedule.list`, **seeded from the device cache
(`loadSchedulesSnap().v`), never `[]`**: an empty list offline is a false claim (`offlineLists.test.mjs` pins the line), with
`schedulesAt` the age of the copy.

**Message**: `schedule.list`. **Export for App**: `useSchedules()`.
