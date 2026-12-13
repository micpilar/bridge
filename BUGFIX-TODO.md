# Bug-fix todo (from BUG-AUDIT.md)

All audit items are implemented. Verification: `npm run typecheck`, `npm test` (121 tests), `npm run build`, local production smoke (`/api/health`, `/api/config`, `/api/rooms`), and production smoke after deploy (health, config, malformed socket join rejected without a crash, private room create/leave) pass.

## P0 — Critical
- [x] C1 Validate every socket payload and contain handler exceptions. (`server/validation.ts`, Zod schemas per event, `safeAck`/`safeNoAck`, hardened handshake.)
- [x] C2 Remove `hostKey` from room views; expose only safe host identity. (`hostKey` deleted; host derives from `seats[seat].isHost`; `selfKey` remains owner-only.)
- [x] C3 Redact dummy's hand from defenders/spectators before the opening lead. (Server gates both `myHand`/`dummyHand` top level and inside `PlayView`; declaring side only before the lead.)

## P1 — High
- [x] H1 Fix Elo actual score for EW players; add both-winner tests. (`server/elo.ts`, `tests/elo.test.ts`.)
- [x] H2 Keep host powers when the host changes seats in the lobby. (`seatRoom()` moves `isHost`; regression test in `tests/rooms.test.ts`.)
- [x] H3 Add the rubber partscore bonus to totals; test totals. (`rubberApply()`, `tests/engine.test.ts`.)
- [x] H4 Rejoin the room automatically after a socket reconnect. (Store re-emits `room:join` on `connect`; `RoomPage` resets its guard on disconnect.)
- [x] H5 Add a human claim deadline that withdraws the claim and resumes play. (45 s connected / 12 s disconnected; regression test in `tests/rooms.test.ts`.)
- [x] H6 Transfer host to a connected human when the host disconnects mid-match. (`reassignHost()`.)

## P2 — Server, security, persistence
- [x] M1 Make rating finalization retry-safe and only finalize after success. (`finalizeRatings()` retries up to 3 times; `apply_rated_game` RPC is idempotent by match id; per-player Elo queue fallback.)
- [x] M2 Cache/debounce presence profile scans and broadcasts. (60 s profile cache, in-flight dedupe, 250 ms debounced broadcasts.)
- [x] M3 Rate-limit hints and stop unthrottled expert Monte Carlo in hints. (Heuristic `rankLegalCards` for hints; 12 hints/minute.)
- [x] M5 Return 400 for malformed REST bodies. (`PATCH /api/me` type checks; registration checks.)
- [x] M6 Keep username, profile and synthetic login email consistent. (`/api/login-email` lookup; normalized stored handles; retrying sync and rollback.)
- [x] M7 Reject host seat configuration that would orphan an occupant. (`configureSeat()` refuses replacing occupied seats.)
- [x] M8 Make the 30-day leaderboard use rated games, not profile edits. (`games.played_at` join; `me` standing support.)
- [x] M9 Sweep abandoned in-progress rooms. (Empty playing rooms removed after 2 h.)
- [x] M11 Rate-limit join/create/chat/invite/hint surfaces. (Per-socket token buckets.)
- [x] M12 Align Supabase profile constraints and revoke direct self-updates. (`supabase/schema.sql`.)
- [x] M13 Handle first-login profile insert races by re-selecting. (`ensureProfile()`.)
- [x] M4 Evaluate expert candidate cards on the same sampled worlds. (`chooseExpert()` samples once, evaluates every candidate against those worlds.)

## P3 — Engine, bots, WJ
- [x] H3 (engine) rubber totals.
- [x] M10 Stop alert text leaking whether the bidder's hand fits. (Neutral off-chart wording in `system.ts`.)
- [x] M14 Fix every reported WJ fallthrough and add regression tests:
  - [x] opener pass after 1C-1D negative
  - [x] strong balanced responder over 1C / 1D
  - [x] 16 HCP opener after 1D-2D
  - [x] penalty double vs strong 2NT
  - [x] missing responder dispatch families
  - [x] 1C-1D strong rebid and 1S-2H family
  - [x] weak-two diamonds continuations
  - [x] competitive deviations after 1C-X, 1NT-X, 1H overcall
  - [x] 1NT-3C transfer continuation, 1M-1NT-2NT, minor responder continuations
  - [x] strength-range labels that depend on the actual hand
  - [x] unreachable/duplicate branches and slam king-ask gaps
- [x] L2 Remove the dead 4-level pre-empt HCP range. (Shape/top-honour opening; regression test.)
- [x] L3 Correct boss-card / claim-all heuristics. (`isBoss()` ignores already-played cards and treats side-suit aces as boss only after trumps are gone.)
- [x] L4 Use the injected RNG for passed-out redeals. (Optional `rng` in `applyAuctionCall()`; seeded test.)
- [x] L1 Add claim/concede analysis fixtures. (`tests/analysis.test.ts`.)

## P4 — Client / UX / intent mismatches
- [x] L7 Countdown width uses the actual deadline.
- [x] L8 Live display-name updates in the current room. (`profile:rename`; seat/member names refreshed.)
- [x] L9 Complete Polish error translations.
- [x] L10 Honor spectate for existing seat holders (or document intentionally). **Documented as intentional**: `?spectate=1` requests a spectator seat for newcomers; an existing seat holder is reattached so a watch link cannot disconnect them mid-deal. (AGENTS §16.)
- [x] L11 Make solo bot preview names match the dealt names. (Preview derives from room/server names.)
- [x] L12 Back arrow leaves the table. (Calls `leaveRoom()`.)
- [x] L13 Fix literal vulnerability class and 14/13 trick counter.
- [x] L14 Make the empty lobby seat non-interactive for non-hosts.
- [x] L15 Remove/secure dead server config. (`publicOrigin`, `sessionSecret`, `isProduction` removed from config, env template, Render, README, AGENTS.)
- [x] L16/I6 Align achievement copy and award logic. (`Regular` counts rated matches; `Clean Sheet` uses per-board opponent results and skips single-deal wins; rated ties earn `rated_game`; `tests/achievements.test.ts`.)
- [x] I1 Either implement the documented natural fallback or correct the docs. (Docs/tutorial/settings now say the coach offers known descriptive calls and always allows pass; dead fallback badge removed.)
- [x] I2 Align the claim tutorial with the real claim flow. (Claims, acceptance, rejection, timeout, and concede explained; trick-winner copy corrected.)
- [x] I3 Rank hint shortlists honestly and honor hint level. (Deterministic heuristic ranking; friendly maps to club ranking; uncontested transfer/Stayman/Gerber/Blackwood meanings filtered after interference; regression test.)
- [x] I4 Show the signed-in player's leaderboard standing. (API `me`, client rendering, rank lookup outside top 100.)
- [x] I5 Normalize username/login email/display name consistently. (Normalized handles, login-email lookup, retrying sync/rollback.)
- [x] I7/L5 Report real room occupancy and full/open seats. (`players`, `humans`, `openSeats`; Home/RoomRow use them.)
- [x] I8 Fix spectator self-chat styling and invite notices. (Only own seat messages are self; invites use system chat.)
- [x] I9 Stop freezing OS theme/language on first load. (No persistence until explicit choice; OS changes followed until then; inline head script aligns first paint.)
- [x] I10 Align README/AGENTS/tutorial with solo, claim, and reconnect behavior. (No turn clock, persistent solo undo, automatic bot claim acceptance, reconnect/reattach notes.)
- [x] I11 Announce passed-out redeals. (Bilingual system chat.)
- [x] I12 Remove or correct misleading unused helpers/flags. (`currentController`, `controllerOfSeat`, `isRatedMatch`, `sideDelta`, `finalDealGain`, `cloneMatch`, `chicagoVulnerabilities`, `fourBid`, `asDummy`, dead `connect_error`; unused i18next/react-i18next/pg dependencies removed.)
- [x] I13 Make room creation/rematch atomic (or report the surviving lobby). (Solo create rolls back on failed start; rematch returns an error and explains the lobby state.)
- [x] I14 Correct analysis/table/tutorial copy that overstates behavior. (Forced cards skipped; suggested cards outlined; table anchor wording fixed.)
- [x] I15 Remove or make the presence heartbeat cheap. (`presence:ping` touches the in-memory presence map; no profile scan.)

## P5 — Config, docs, verification
- [x] Use `import.meta.dirname` in Vite/Vitest configs.
- [x] Add regression tests for malformed payloads, redaction, host moves, Elo, rubber totals, claims. (`tests/validation.test.ts`, `tests/rooms.test.ts`, `tests/elo.test.ts`, `tests/engine.test.ts`, `tests/analysis.test.ts`, `tests/achievements.test.ts`.)
- [x] Run typecheck, full tests, build, local QA, production smoke. (Typecheck, 112 tests, build, local HTTP smoke, and post-deploy production HTTP/socket smoke pass.)
- [x] Commit and deploy. (`8867b94`; Render deploy `dep-dceqkfl9el5s73bk2bag` is live.)

## P6 — Re-audit (N1–N8)

- [x] N1 Emit debounced presence updates instead of re-arming a dead timer forever. (`schedulePresenceBroadcast()` now calls `broadcastPresence()` once per 250 ms window; `tests/presence.test.ts`.)
- [x] N2 Keep spectators spectators on reconnect and exempt same-room rejoins from the join quota. (Store sends `spectator` from `yourSeat`; server remembers recent players for 2 min and skips the quota for reconnects; `tests/rooms.test.ts`.)
- [x] N3 Fix Gerber king responses to use normal bid order (C < D < H < S < NT) with level increments after NT. (King responses to 4♥/4♠/4NT asks are now legal; tests at every ask level in `tests/wj.test.ts`.)
- [x] N4 Key rate limits by stable player key and IP instead of socket id, and stop clearing them on disconnect. (Reconnect bypass regression in `tests/rooms.test.ts`.)
- [x] N5 Make the fallback Elo/history path retry-safe. (Pre-game rating/count snapshots, conditional profile updates, one cached rating plan per match, and one-time missing-RPC warning; `tests/elo.test.ts`.)
- [x] N6 Remove unreachable responder branch and unused `canClaimAll()`; make `isBoss()` require every higher honour to be seen. (`tests/bots.test.ts`.)
- [x] N7 Choose the Home tip once per mount with a lazy state initializer. (`Home.tsx`.)
- [x] N8 Invalidate the profile cache after ratings and registration, and guard against stale in-flight scans repopulating it. Revision-guarded cache plus `tests/presence.test.ts` race test.

Verification: `npm run typecheck`, `npm test` (121 tests), `npm run build`, local production smoke, and post-deploy production smoke pass. Deployed in `dbfff4b` (Render `dep-dcf5h1etlv9c73cfdrng`); production health/config, malformed socket payload handling, spectator reconnect with an open seat, and reconnect-proof create throttling were verified live.
