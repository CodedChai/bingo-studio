# Bingo Studio backlog

Nothing open.

## Done: inactive-room expiration

Rooms are deleted after **30 days of inactivity** (`INACTIVITY_MS` in `worker/index.js`). Qualifying activity: create, join, recovery-link sign-in, opening a live connection, and any applied command (including marks). Plain reads and duplicate commands do not count. The deadline is `room.expiresAt`, shown in the room header. A Durable Object alarm and a lazy check on first access both retire the room with the normal deleted-room tombstone, so cards and access are removed and the code cannot be reused. Rooms created before this change get a deadline on their next activity.
