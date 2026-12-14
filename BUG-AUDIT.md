# Bridge — bug & unintended-behaviour audit

Date: 2026-12-12 · Scope: full repository (`src/engine`, `src/wj`, `src/bots`, `src/shared`, `server/`, `src/client`, `supabase/schema.sql`, root configs)

## Baseline (verified by running)

- `npm run typecheck` — **passes**.
- `npm test` — **82/82 tests pass** (6 files).
- `npm run build` — **passes** (client + server bundle).

So every issue below is a logic/security/robustness defect that the current test suite does not cover. There are no tests at all for `server/rooms.ts`, `server/elo.ts`, `server/supabase.ts`, `src/client/store.ts`, redaction, or the socket protocol.

Severity: **Critical** = remote crash / credential or hand leak · **High** = wrong ratings/scores, unstartable rooms, deadlocked games, broken reconnect · **Medium** = stalls, lost updates, amplification, wrong help text · **Low** = cosmetic, dead code, minor i18n.

---

## Critical

### C1. One malformed socket payload crashes the whole server (unauthenticated remote DoS)
Socket handlers in `server/index.ts:226-308` pass client payloads straight into `RoomManager` methods with no validation and no `try/catch`. Those methods assume well-typed input (`payload.code.trim()`, `payload.name.trim()`, `payload.seats[seat]`, `payload.text.trim()`, `room.seats[seat].kind`, `call.type`, …). Socket.IO does not catch handler exceptions, so any throw is an uncaught exception that kills the process and every live room.

**Reproduced live:** connected a client and sent `room:join` with `{}` →
```
TypeError: Cannot read properties of undefined (reading 'trim')
  at RoomManager.joinRoom (server/rooms.ts:528)
```
Server process exited; `/api/health` stopped responding. Equivalent crash inputs exist for `room:create` (missing `name`/`seats`), `room:seat`/`room:configure` (invalid `seat`), `auction:call` (missing `call`), `play:card`/`chat:send`/`invite:send` (null payload), etc.

Fix: validate every payload (the `zod` dependency is already installed but unused anywhere) and wrap handlers so one bad message returns an ack error instead of dying. Also validate enum fields (`scoringMode`, `botLevel`, `kind`, `seat`) server-side — today a bogus `scoringMode` silently degrades to single-board behaviour while being echoed back in views.

### C2. `hostKey` in every `RoomView` leaks the host's guest credential to all table members and spectators
`viewFor()` (`server/rooms.ts:412`) sends `hostKey: room.hostKey` to every socket in the room. The host key is `socket.data.playerKey`, which for guests **is the guest key itself** (`server/index.ts:209`) — the bearer secret that proves identity and reclaims a seat.

**Reproduced live:** a second player in the room received `hostKey: "alicekey123"` — exactly the host's guest key. Anyone at (or spectating) the table can reconnect with that key, `joinRoom` finds the existing seat by `playerKey`, and they can act as the host: configure seats, start, rematch, bid and play their cards. For signed-in hosts the key is the account UUID (lower impact, still unnecessary disclosure).

Fix: drop `hostKey` from `RoomView`; send a per-viewer `isHost: boolean` (or let the client derive it from `seats[seat].isHost` + `yourSeat`, which the view already contains). Same audit applies to any future identity field — `selfKey` is correctly only sent to its owner.

### C3. Dummy's hand is sent to defenders and spectators before the opening lead — server does not enforce the reveal rule
`buildBoardView()` (`server/rooms.ts:272-273,315,328`) copies `dummyHand` into every viewer's `RoomView` as soon as a play state exists. The UI hides it until the first card is played (`GameTable.tsx:532`), but the cards are in the socket payload for anyone to read in devtools or a custom client, and a spectator (or a defender with a second screen) can relay them.

**Reproduced live:** in a 1NT contract with 0 tricks played, the East defender's view contained all 13 dummy cards, and so did a spectator's view, while `allHands` was correctly absent.

Fix: gate server-side — send `dummyHand` only to the declaring side (declarer, dummy, and a human dummy controlling a bot declarer) until `currentTrick.length > 0 || tricks.length > 0`; send it to everyone only after the reveal, and to spectators only after the reveal.

---

## High

### H1. Elo deltas are computed from North–South's perspective for *both* sides — EW winners lose points, NS winners give points to the losers
`server/elo.ts:33-38`: `actual` is 1 when NS wins and 0 when EW wins, then every player (including EW) gets `k * (actual - expectedForTheirSide)`. The actual score must be flipped for EW players.

**Reproduced:** four 1000-rated players, K=24 → NS wins: **all four players +12** (losing EW pair gains too). EW wins: **all four −12** (winning EW pair loses points). Ties correctly give 0±. Ratings therefore drift based on which side happened to win, not on who played.

Fix: compute `actualForPlayer = player.side === winner ? 1 : player.side === 'tie' …` i.e. 1 if the player's side won, 0.5 on tie, else 0. Add unit tests for both winners — there are currently none for Elo.

### H2. Host who changes seat in the lobby permanently loses host powers (room can never start)
`seatRoom()` (`server/rooms.ts:722-742`) frees the old seat but never clears/moves `isHost` and never updates `room.hostKey`. The client still thinks the mover is host (`hostKey === selfKey` ⇒ start button shown, `LobbyRoom.tsx:163`), but every host check finds `isHost` on the now-empty old seat whose `playerKey` is null, so start/configure/rematch are rejected forever.

**Reproduced live:** host moved N→E; view showed `isHost:true` on empty N and `hostKey===selfKey`, then `room:start` → *"Only the host can start."* and `room:configure` → *"Only the host can change seats."* The only escape is another player taking the old seat, at which point *they* silently become host.

Fix: in `seatRoom`, if the old seat was host, clear it, set `isHost` on the target, update `hostKey/hostName`, or simply call `reassignHost(room)` (and prefer the mover).

### H3. Rubber scoring silently drops the 50-point partscore bonus
`rubberApply()` (`src/engine/scoring.ts:198-213`) adds contract points, overtricks, slam and insult points to totals, and the game bonus when a leg completes — but never `score.partscoreBonus`. Chicago does add it when the contract doesn't complete a game (`scoring.ts:272`), so the two modes disagree.

**Reproduced:** 2♥ making 9 tricks (60 contract + 30 overtrick + 50 partscore = 140): duplicate score 140, Chicago totals 140, **rubber totals 90**. The board breakdown shown to players still lists "Partscore bonus 50", so board scores don't sum to match totals in rubber. Game contracts are unaffected; every made partscore undercounts a rubber match by 50 (and stored history/Elo-input scores inherit the wrong totals).

Fix: in the made branch, add `score.partscoreBonus` when the leg does not complete (mirror Chicago). The existing test (`tests/engine.test.ts:198`) only asserts legs/games, not totals — extend it.

### H4. Reconnecting players never rejoin their room — stale table, all actions rejected
Socket.IO auto-reconnect creates a *new* socket id; the server's `disconnect()` removes the member (`server/rooms.ts:666-703`). On reconnect, `RoomPage` never re-joins: the effect returns early when `room.code === clean` (stale view still in the store) and the `attempted` ref blocks a second `joinRoom` for the same code+mode (`RoomPage.tsx:30-41`). Result: the player sees a frozen table, receives no further `room:view`s, and every bid/card is rejected ("not in a room"/spectator), while in multiplayer the server's 12 s disconnected timers auto-play their cards. Recovery requires manually navigating away and back.

Fix: on socket `connect`, if the store holds a room code, re-emit `room:join` (server re-finds the seat by `playerKey`); clear the RoomPage `attempted` guard on disconnect.

### H5. A claim can stall a multiplayer table forever — no timeout for human responders
`schedule()` (`server/rooms.ts:1194-1202`) only sets a timer for bot claim responders. If any connected human responder never clicks accept/reject, the game is stuck in `claim` status indefinitely (play timers don't run during a claim; the claim is only withdrawn if someone leaves/disconnects). A claimer can therefore freeze a table — including via their own partner never responding.

Fix: add a claim deadline (e.g. 45 s connected / 12 s disconnected, matching turn clocks) that withdraws the claim and resumes play.

### H6. Host is never transferred mid-match — a disconnected host keeps rematch/start rights forever
`reassignHost()` returns early when `seat.playerKey && (connected || status !== 'lobby')` (`server/rooms.ts:650`), i.e. in playing/finished rooms the (possibly long-gone) host stays host. When the match finishes, nobody else can rematch. This contradicts the documented "host transfers on leave/disconnect when possible".

Fix: in non-lobby states, transfer host to a *connected* human seat when the current host is disconnected (keep the playerKey-retention condition only for lobby seat freeing).

---

## Medium

### M1. Rating finalization is fragile and non-atomic
`finishRoom()` sets `room.finalized = true` **before** the async `finalizeRatings()` (`rooms.ts:1331-1334`). Inside, a single missing profile (`if (!profile) return`, l.1353 — deleted account or transient Supabase failure) silently aborts the whole batch (no Elo, no history, no achievements) and it is never retried. `applyEloUpdates()` (`supabase.ts:259-276`) is a per-player read-modify-write: two rated matches finishing concurrently for the same player lose one update (rating and `games_rated`), and a crash mid-batch leaves some players updated with no game-history row.

Fix: only mark finalized after success (with retry/backoff + logging), and move Elo application into a single Postgres RPC/transaction keyed by match id for idempotency.

### M2. Presence broadcast does a full profiles-table scan on almost every socket event
`broadcastPresence()` → `listPlayers()` → `publicProfiles()` paginates **all** profiles (1000-row pages) and emits the result to every socket. It is triggered by connect, join, leave, create, disconnect and finalization, with only a revision counter to discard stale *emits* (the queries still run). Cost grows linearly with total registered users per event; on the free-tier deployment this is a latency/DB-load amplifier anyone can trigger by connecting/disconnecting.

Fix: cache the profile list (short TTL, refresh on profile change), merge with the in-memory presence map, debounce/coalesce broadcasts.

### M3. Hints (and expert bots) run synchronous Monte Carlo on the server event loop, unthrottled
`hintCards()` always uses the expert chooser regardless of its `level` argument (`src/bots/hints.ts:102-110`, `void level`), i.e. 24 hidden-hand samples × every legal card × full playouts, computed synchronously inside the `hint:request` handler (`rooms.ts:1066`). Any player can spam hints and stall all rooms sharing the single-threaded process; expert bot turns have the same blocking profile.

Fix: rate-limit hints per socket (and return the heuristic ranking, reserving Monte Carlo for bot play), or move evaluation off the hot path.

### M4. Expert card play compares candidates on *different* random worlds
`chooseExpert()` (`src/bots/play.ts:296-313`) draws fresh hidden hands for each candidate card (the injected rng simply continues), so candidate scores are not comparable — a card can win because it drew easy worlds. Standard Monte Carlo evaluation should reuse the same sampled worlds for every candidate.

Fix: sample N worlds once, evaluate all legal cards against each world, average.

### M5. Malformed REST bodies produce 500s instead of 400s
`PATCH /api/me` casts the body to string fields and passes them to helpers that call `.trim()`/`.slice()` (`server/index.ts:109-124`, `supabase.ts:198-211`, `account.ts:12-14`). A non-string `username`/`displayName`/`avatarSeed` throws → 500. (Fastify contains these per-request, unlike C1.) Fix with runtime type checks / zod.

### M6. Username change can desync the synthetic login email and lock the account out
`PATCH /api/me` first rewrites the Supabase Auth email to match the new username (`syncLoginUsername`), then updates the profile; on profile failure it tries to roll the email back (`index.ts:119-130`). If the rollback also fails, the auth email and profile username diverge permanently. Sign-in derives the email *from the typed username* (`auth.ts:32`), and there is no recovery flow, so the user can no longer log in. Fix: store/resolve the login email server-side (e.g. lookup endpoint by profile), or verify-and-retry the pair as one operation with alerting.

### M7. Host-seat configuration can orphan members
`configureSeat()` allows replacing a seat occupied by the *caller's own* key (another tab/seat). It swaps in a fresh seat config, wiping `playerKey`/`socketIds`, while the caller's `Member.seat` still points there — a ghost member whose `yourSeat` is set but who fails every `seatOfMember` check and can neither act nor rejoin cleanly. Fix: reject configuring a seat with any occupant, or eject/update affected members.

### M8. 30-day leaderboard is keyed on profile edits, not rated games
`leaderboard('30d')` filters `profiles.updated_at >= cutoff` (`supabase.ts:216-218`), and a DB trigger bumps `updated_at` on *any* profile update (display-name change included). A player who edits their name appears on the "last 30 days" board without playing; the filter should join `games.played_at`.

### M9. Abandoned in-progress rooms are never swept
`sweep()` only deletes empty *lobby* (45 min) and *finished* (2 h) rooms (`rooms.ts:1523-1532`). A playing room whose humans all disconnect stalls (bots finish their turns, then a disconnected human's turn blocks solo games forever — versus-bots has no clock) with `members.size === 0` but status `playing`, leaking forever. Fix: sweep empty playing rooms after a timeout (and/or finish them when all humans are gone).

### M10. Alert explanations leak hand-fit information to opponents
For an off-chart human bid, `alertFor()` broadcasts an explanation that the call is outside the system "*for this hand*" (`src/wj/system.ts:186-191`), computed by running the suggestion engine on the bidder's actual hand. Opponents learn that the hand doesn't fit the normal strength/shape branch for that call. (Canonical meanings in `meanings.ts` mitigate this only for uncontested auctions.) Consider neutral wording ("player's own call") that isn't conditioned on the hand.

### M11. No rate limiting on socket abuse surfaces
Room-code guessing (6 chars from a 32-char alphabet, unlimited `room:join` attempts against private rooms), chat spam (length-capped but rate-unlimited), room creation (rooms accumulate until sweep), invites, and hints (M3) are all unthrottled. CORS is `origin: true` (`index.ts:184`), so any website can open guest sockets against the server (auth is by handshake token, so this is resource abuse rather than CSRF). Add per-IP/per-socket rate limits on join/create/chat/invite/hint.

### M12. Direct PostgREST self-update bypasses server-side profile validation
`supabase/schema.sql:21,105-106` grants `authenticated` direct `UPDATE (display_name, username, avatar_seed)` on profiles with a username check of `{1,20}` (app requires `{3,20}`, `account.ts:2`) and no length limits on display name/avatar seed. A signed-in user can set a 1-char username or oversized strings via the anon API, bypassing `cleanDisplayName`/username rules. Align the DB constraint with the app and add length checks, or revoke direct update and force the server API.

### M13. First-login race in `ensureProfile`
Two concurrent requests for a brand-new user both find no profile and both insert; the loser hits the PK conflict, the retry loop only varies the *username* (still same `id`), exhausts 6 attempts and returns null → intermittent 401 on `/api/me` or silent guest fallback on socket auth during first sign-in. Fix: on conflict, re-select and return the existing row.

### M14. WJ branch fallthroughs bid pass (or a wrong-strength call) in forcing/strong sequences — bots and hints blunder
Many branch functions in `src/wj/responses.ts`, `rebids.ts` and `responder.ts` return a single suggestion and end in an unconditional fallback (pass, or a fixed 1NT) that ignores strength/shape cases the earlier guards missed. Because the same engine drives bot bidding *and* the hint panel, these are wrong recommendations to humans as well as bot blunders. **Verified by executing `suggestBids` on constructed hands:**

- Opener (15 HCP, five diamonds, no 4-card major, <5 clubs) after partner's negative 1♦ to 1♣ is told to **pass** (`rebids.ts:53`), making responder's artificial 1♦ the contract. The weak branch of `after1C1D` only handles 4-card majors and 5+ clubs.
- Responder with 18 HCP balanced, no 4-card major and no 5-card minor over a 1♣ opening is told **1NT** with the explanation "7–10 HCP" (`responses.ts:93` unconditional fallback; the 11–12 and 13–16 guards above it miss 17+).
- Responder with the same 18 balanced hand over 1♦ is told to **pass** (`responses.ts:123`) — a game-force hand passed out.
- Opener with 16 HCP after 1♦–2♦ (constructive raise) is told to **pass** (`rebids.ts:235-239` — everything under 18 passes, including invitational/game-try strengths).
- Against an opponent's **strong 2NT** opening (23–24 balanced in this system), an 18-HCP hand is told to **double for penalty** as the top suggestion (`competitive.ts:235` checks only `H >= 16`, never the NT opening level; verified by execution — vs 1NT the same double is intended, vs 2NT it is a blunder an expert bot will actually make).
- Responder sequences not in the dispatch table (e.g. after 1♣–1NT–2♣) fall through to a generic pass (`responder.ts:567-570`) even with 11 HCP and 4-card majors (verified).
- `after1C1D` in `responder.ts:43-45` is a stub that **always passes**, even after opener's strong (18–22) jump rebid — a negative responder with 3 HCP passes 2♥ (verified). The 1♠–2♥ family is dispatched to `after1S2C` (`responder.ts:550`) but none of its keyed branches match `1S-2H-…`, so responder also passes there regardless of fit/strength (verified after 1♠–2♥–3♥ with a spade fit).
- Compounding: canonical meanings replace branch text based on the bid sequence alone (`meanings.ts:123-126`), so the 18-HCP pass over 1♦ above is *explained to the whole table* as "fewer than 7 HCP" (verified). The meaning layer assumes the branch guards held; when a fallthrough produces the call for other reasons, the broadcast alert is false.
- Weak-two diamonds has no continuations: `responderRebid` only routes `2H`/`2S` openings to `afterWeakTwo` (`responder.ts:559-560`) and the opener-rebid dispatch has no `2D-…` cases at all (`rebids.ts:390-509`), so 2♦ auctions rely on the generic natural fallback/pass. Verified: a weak-2♦ opener **jumps to 4♦ over partner's 3♦ invite** (`natural-fit`, `rebids.ts:516-518`) and **passes** partner's 2NT enquiry — both wrong; the chart defines shortness-answer continuations only for 2♥/2♠, and neither invented response matches the invented invite.
- **PDF-verified competitive deviations** (against `wj_mini.pdf` §§XIV–XVII, all verified by execution): after partner's 1♣ is doubled, a 13-HCP responder with 4 hearts is told to **redouble** as top suggestion — §XIV has no redouble (that is §XV for 1♦/1♥/1♠ doubles) and says other responses are unchanged, yet the programmed XX (priority 6) outranks the natural 1♥. After 1NT doubled, §XVI(d)'s jump-to-3 forcing response to an 8+ HCP five-card suit is missing entirely (only XX and a 2-level non-forcing bid are offered, so 13 HCP with six hearts redoubles). After a 1♥ overcall, §XVII(d) distinguishes X = exactly 4 spades from 1♠ = 5–6 spades, but the cue-bid (priority 4) and X (priority 5) both outrank the 1♠ suit bid — a 13-HCP hand with six spades is told to cue-bid the opponents' hearts first, hiding the suit.
- **PDF-verified responder-rebid holes**: `after1NT3C` (transfer-to-diamonds continuation) is defined but never dispatched, so 1NT–3♣–3♦ responder passes with any strength (verified); 1H–1NT–2NT and 1S–1NT–2NT invites fall to generic pass even at maximum responder values (verified with 10 HCP over the 1H sequence); 1D–2C, 1D–2D, 1D–2NT and 1C–2C/2D responder continuations are similarly absent from `responderRebid`'s dispatch (`responder.ts:541-570`), which defaults to pass.
- **Strength-range labels that ignore the hand**: opener rebids after 1♣–1♥ (`rebids.ts:66`) and 1♣–1♠ (`rebids.ts:83`) return "12–14" texts for *any* sub-18 hand, including 15–17 HCP hands that the PDF continues with forcing/stronger rebids (3-level bids, reverses handled only in sibling branches). The explanation shown to the table states a range the bidder doesn't hold.
- Extended fuzzing (300 deals each at expert and friendly, all dealers) found no illegal suggestions or non-terminating auctions — legality is solid; the failures above are purely *chart-coverage/meaning* failures, which is why the existing fuzz (legality + completion only) stays green. Max auction length observed was 17 calls, consistent with fallthrough passes ending most auctions early.

Related unreachable/duplicate branches that mask chart intent: the 5-card-major forcing responses at `responses.ts:81-86` are shadowed by `majorResponse` above them; the 3♥/3♠ responses in `respondTo2C` (`responses.ts:255-260`) are unreachable behind the 4-card-major checks; the `H >= 5`/`S >= 5` cases in the `2C-2D` rebid (`rebids.ts:444-445`) are unreachable behind `>= 4`; `responder.ts:503-505` has two identical branches. In slam, `kingAskSuggestions` only covers Gerber responses of 4♦/4♥ (0–1 aces) — after a 2-ace response (4♠/4NT/5♣) there is no king-ask continuation, and a 5-value Blackwood hand (4 aces + trump king) falls through to the "2 values + 3 side kings" 6♦ response (`slam.ts:87-112`).

Fix: audit each branch function's fallthrough against the PDF chart (uncovered strong hands should bid 2NT/3NT/Gerber, uncovered opener shapes should rebid their suit), and add one regression test per sequence family asserting the *category* of the suggested call for representative strong/weak/shape hands — the current fuzz test only checks legality/completion, which these blunders all pass.

---

## Low / dead code / cosmetic

- **L1. Claimed/conceded boards have no analysis test fixture** (tests only cover full-play boards and no-play boards, `tests/analysis.test.ts`). Manually verified one claim-after-5-tricks fixture: DDS accepts the partial trace and review works (20 cards reviewed) — so this is a coverage gap, not a known failure.
- **L2. WJ opening chart has a dead branch.** The 4-level pre-empt requires `hcp >= 8 && hcp <= 13` (`opening.ts:58`) inside an outer `6–11 HCP` guard (l.43), so 12–13 HCP hands with a 7-card suit can never take it and instead open at the 1-level. The weak-two major condition `hcp <= 11` (l.76) is likewise always true inside the guard. Verified against `wj_mini.pdf` §I: the 4-level pre-empt is defined by suit quality (~8 tricks, two top honours) with no HCP range, so the dead range is an implementation artifact, not a chart rule. Related extension: the code also opens strong 2♣ on 8.5+ quick tricks below 23 HCP (`opening.ts:22`), which the PDF (23+ PC only) does not list — deliberate per AGENTS, but it is a deviation from the printed chart.
- **L3. Boss-card heuristics over/under-claim.** `isBoss()` (`bots/play.ts:57-68`) treats any ace as boss even when it can be ruffed (hint text then calls it a "sure winner"), and counts already-played higher cards (from `seen`) as disqualifying, so remaining bosses are missed. `canClaimAll()` (l.351) is exported but currently unused — don't wire it up without fixing this.
- **L4. Passed-out redeals ignore the injected RNG.** `handlePassedOut()` uses `defaultRng()` instead of the match's rng (`match.ts:173-183`), so seeded tests/replays can't reproduce redeals.
- **L5. Room list counts are misleading.** `summarize()` hardcodes `players: 4` and computes `occupied` then never uses it (`rooms.ts:213-228`); the UI displays configured human-seat count, not occupancy (`RoomRow.tsx:33`, plus an unused `full` variable at l.12).
- **L6. Dead protocol/code paths.** `ratedPlayersFromProfiles()` is a stub returning `[]` (`elo.ts:43-52`); `presence:ping` is defined in protocol + server but never emitted by the client; `GameView.chicagoVulnerabilities` is never populated by `createMatch`; `ChicagoScoreState.finalDealGain` is computed then discarded in `scoreCompletedBoard`; `cloneMatch()` is unused (and shares `play.claim`/auction entry objects if ever used for undo — the server correctly uses `structuredClone`); `Analysis.fourBid` is hardcoded `4` (`wj/core.ts:156`); `void isBid` (`system.ts:205`); a dead second `connect_error` handler capturing stale state (`store.ts:199-201`); unused deps `i18next`, `zod`, `pg`. Harmless individually; collectively they obscure the real contracts (and C1/M5 are the *consequences* of zod never being wired in).
- **L7. Countdown bar assumes a 45 s deadline.** `useCountdown` divides by 45 000 (`Timer.tsx:18`), so 12 s disconnected-person deadlines render at ≤27% width. Cosmetic.
- **L8. Display-name changes don't reach a live room.** `setDisplayName` only rewrites local socket auth and reconnects when *not* in a room (`store.ts:284-292`); seated players keep seeing the old name (server seat/member names are set at join) until they leave/rejoin.
- **L9. Polish translations missing for several server errors.** `errors.ts` has no entries for "There is no card to undo.", "You can undo only your own card.", "Undo is no longer available.", "The match is complete.", "Only players can get ready." (it maps a stale "Only players can advance." instead), and engine-thrown messages surfaced via catch blocks (e.g. "Not this seat's turn" with a curly apostrophe, "Illegal call" without period) fall through untranslated.
- **L10. `joinRoom` with `?spectate=1` is ignored for existing seat holders** — they are reattached as players (`rooms.ts:534-555`). Surprising but arguably convenient; flagging as unintended.
- **L11. Solo-room preview names don't match dealt bot names** (`CreateRoomModal.tsx:207-210` hardcodes "Bot/Polaris/Vega"; the server assigns random names). Cosmetic.
- **L12. GameTable back arrow doesn't leave the table.** It only navigates (`GameTable.tsx:639-646`), unlike the menu's Leave button which calls `leaveRoom()` (l.1424-1434). The socket stays a connected member: the seat remains occupied, presence still reports the player in that room, and (compounding H5's class of stall) a scored board's ready-flow keeps waiting for a player who believes they left. Navigating via top-nav links has the same effect. Fix: call `leaveRoom()` in the back handler (or confirm).
- **L13. Literal `{board.vulnerability}` class string** (`GameTable.tsx:661`): `className="vuln {board.vulnerability}"` is not a template literal, so the `.vuln.NS/.EW` styling (`styles.css:1588`) never applies. Also the footer trick counter renders "14/13" once play completes (`tricks.length + 1`, l.985). Cosmetic.
- **L14. Empty-seat bubble in the lobby is a dead-end button.** Clicking it calls `takeSeat` on a seat configured `empty`, which the server rejects with an error toast (`LobbyRoom.tsx:44-47` vs `rooms.ts:718`). Should be non-interactive for non-hosts.
- **L15. Dead server config with an insecure default.** `sessionSecret` (`'bridge-dev-secret'`), `publicOrigin` and `isProduction` in `server/config.ts:6-11` are defined but referenced nowhere. Harmless today; dangerous if a future change starts signing with that default secret. Remove or read them properly.
- **L16. "Regular" achievement text vs. implementation mismatch.** The description says "Play 10 matches" (`achievements.ts:47-52`), but it is only awarded in the rated path when `gamesRated >= 10` (`rooms.ts:1380-1381`) — casual/solo matches never count toward it, despite the wording.
- **`__dirname` in `vite.config.ts`/`vitest.config.ts`** (ESM project) works via Vite's config loader today but Vitest already warns it will break under the native config loader; switch to `import.meta.dirname`.

## Programmed to do one thing, actually does another (intent mismatches)

Separate from defects above: places where names, comments, docs or UI text promise one behaviour and the wiring implements a different one. Items already reported as bugs are cross-referenced rather than repeated in substance.

- **I1. The documented "natural fallback" does not exist.** README ("fall back to sound natural bridge and are labelled as a natural fallback"), the Tutorial ("engine chooses a sound natural call and labels it"), the `system.ts` header comment and AGENTS §11 all promise labelled natural fallbacks for off-chart sequences. No code path ever produces rule `natural-fallback` (grep: only the client's dead check at `GameTable.tsx:401`); undefined sequences get a generic pass (`pass-default`/`pass`). The fallback chip in the hint UI can never appear.
- **I2. The claim tutorial describes a different feature than the claim button.** Tutorial: "You can claim **when every remaining card is a winner**". The implemented claim is an arbitrary 0…remaining-tricks declaration by whoever controls the current turn (`rooms.ts:914-935`), with no winner-check — and the purpose-built `canClaimAll()` detector (`bots/play.ts:351`) is exported but called nowhere. The tutorial teaches a safety condition the game neither checks nor hints at.
- **I3. Hints are sold as ranked shortlists; only the first card is ranked.** `hintCards` documents "ranks legal cards" (Tutorial: "The coach ranks legal cards"), but slots 2–3 are simply the first legal cards in hand order after the expert pick (`hints.ts:113-118`), and its `level` parameter is voided — the doc says "using the bot heuristic" while the code always runs expert Monte Carlo. Bidding hints similarly merge uncontested-chart candidates into contested auctions (`system.ts:92-99`), so competitive suggestions can carry uncontested meanings the chart never assigned there.
- **I4. Leaderboard plumbing that goes nowhere.** The API computes and returns `me` for the signed-in viewer (`index.ts:134-140`), but the page fetches without a token and ignores `me` entirely — a signed-in player outside the top-100 can never see their standing. (The 30-day filter itself is covered in M8.)
- **I5. Username rules are enforced at the door and bypassed at the desk.** Registration requires 3–20 chars, but auto-created profiles (`ensureProfile`) take a cleaned display name of any length ≥1 (the DB constraint allows `{1,20}`). Conversely, a *valid* new handle like `_ab_` passes `usernameProblem`, yet `updateProfile` stores the cleaned `ab` while the login email is synced to the un-cleaned `_ab_` — after such a change, signing in with the displayed handle (`ab`) derives the wrong synthetic email and fails. The stored handle, the login identifier, and the directory handle are three different strings.
- **I6. Achievement definitions vs. award logic.** "Clean Sheet — win a match while conceding no points" fires on **every** single-deal win (single-mode scores are one-sided by construction, so the loser's total is always 0 in `matchAchievements`). "Ranked Player — finish a rated match" is withheld on rated ties (`rooms.ts:1379`). "Regular — play 10 matches" counts only rated games (L16). Each awarded (or withheld) badge contradicts its own description in one mode.
- **I7. Room-list "players" measures configuration, not people.** `summarize()` hardcodes `players: 4` and counts *configured* human seats (`rooms.ts:213-228`); the Home page sums that into a "players at tables" stat, and `RoomRow` decides Watch-vs-Join by `humans >= 4` — so a four-human-seat room with three open seats is labelled full and joins you as a spectator even though seats are free (see also L5). The programmed occupancy/fullness signal is actually a seat-configuration count.
- **I8. Chat identity styling lies for spectators.** `isSelf = yourSeat === message.seat` (`ChatPanel.tsx:50`) makes *every* spectator's messages render as your own "self" bubbles, since all spectators share the seat value `'spectator'`. Separately, `sendInvite` posts its "Invited a player" notice through the regular player-chat path (`rooms.ts:1519`), so a system notice appears as an emote-styled message authored by the inviter.
- **I9. "Follow the system" preferences are one-time snapshots.** The theme provider persists the *initially derived* theme on mount (`theme.tsx:23-28`), freezing the OS preference it detected at first load forever; language does the same (`i18n.tsx:30-34`). Neither settings UI offers "system", yet first-load behaviour presents as if it tracks the OS. The static `lang="en"`/dark `theme-color` in `index.html` also mismatch the first paint for light-PL users.
- **I10. Reconnect/solo equivalence is promised twice and delivered differently.** README ("reconnectable seats… reconnects and shared room codes behave exactly like multiplayer") and AGENTS §3/§16 ("solo… behaves exactly like multiplayer") vs. the implementation: solo (versus-bots) has no turn clocks, persistent undo, and bot-auto-accepted claims where multiplayer has deadlines, closing undo windows, and explicit human claim answers (`rooms.ts:1182-1216`, `applyPlay` undo rules) — and reconnect itself is broken in both (H4). AGENTS also contradicts itself on claims: §6 "Claims are immediate and accepted" vs. the pending-claim implementation described in §16.
- **I11. Passed-out redeals are silent.** The engine "redeals the same board" (`match.ts:173-183`) by replacing the board inside the final pass; no chat/system notice is emitted, so players just see a fresh empty auction for the same board number with different hands. The programmed "redeal this board" reads to users as "the game restarted."
- **I12. Exported helpers that would do the wrong job if used.** `engine/play.ts` ships `currentController`/`controllerOfSeat` implementing declarer-always-plays-dummy — ignoring the bot-declarer/human-dummy takeover that the actually-used shared `controllerForSeat` exists for; both are unused today. `isRatedMatch()` (name: "this match was rated") returns true for finished bot/guest matches that are never rated (actual gate is in `finalizeRatings`). `sideDelta()` returns the declarer's signed score and 0 for defenders even when down — i.e. it never credits the penalty to the defending side its name promises. `finalDealGain` is computed per Chicago board and thrown away (L6). `play:card`'s `asDummy` flag is programmed into the protocol and client, then ignored server-side (`_asDummy`, `rooms.ts:843`) — the server recomputes control authority (correctly), making the flag pure noise in the contract.
- **I13. Room creation is programmed atomic, implemented two-step.** `createRoom` fully creates + broadcasts the room, *then* attempts the solo start; on failure it returns `{ok:false,error}` while the lobby room (and host membership) persists — the client reports creation failed for a room that now exists and may be listed. Likewise the MatchSummary "Rematch" button silently degrades to an unstarted lobby when start validation fails (`rooms.ts:1125-1129`) instead of rematching or explaining.
- **I14. Analysis and table copy overstate coverage.** The analysis panel says "**Every** played card is checked" with DDS, but `cardsReviewed` only counts cards with a genuine choice (`analysis.ts:745`); forced cards are never reviewed. The Tutorial promises "the winning card is outlined" — no outline is applied to the winning card; the whole completed trick animates toward the winner's seat pod. "The table **always** draws you at the bottom, partner at the top" is false in the human-dummy takeover (anchor flips to the bot declarer, `GameTable.tsx:379`) and for spectators (anchored as South, l.343).
- **I15. Presence heartbeat programmed as a directory broadcast.** `presence:ping` exists in the protocol as a keepalive, and its handler re-registers presence — which triggers a full profiles scan + broadcast to all sockets (M2). The client never sends it, so the programmed heartbeat is dead code whose only possible effect, if ever wired up naively, would be the expensive thing it was meant to avoid. Related: `roomOfAccount` assumes an account is in at most one room; the same account in two tabs/tables is reported as being in whichever room iterates first.

## Test-coverage gaps (why the above shipped)

No tests exist for: `server/elo.ts` (would have caught H1), rubber *totals* (H3 — test asserts legs/games only), `RoomManager` (seat/host moves H2/H6, claim timeout H5, redaction C2/C3, malformed payloads C1), reconnect (H4), or Supabase helpers (M1/M5/M6/M13). The WJ fuzz test checks legality/completion, not chart correctness, so L2-class issues pass. Recommended first regressions: Elo both-winner cases, rubber partscore totals, a redaction test asserting defender/spectator views contain no dummy/declarer cards before the lead and no other seat's `playerKey`, a malformed-payload test per socket event, and host seat-move/rematch tests.

## Post-fix verification (commit `8867b94`, re-audit 2026-12-12)

`npm run typecheck`, `npm test` (112 tests, 10 files) and `npm run build` all pass. Independently re-executed against the fixed code:

- **C1 fixed:** malformed `room:join {}` now acks `{ok:false,error:'Invalid room code.'}`; server stays alive.
- **C2 fixed:** room views have no `hostKey` (verified live — `undefined` for a member and a spectator).
- **C3 fixed:** defender and spectator views show `dummyHand` length 0 before the opening lead (verified live).
- **H1 fixed:** equal-rating deltas are now NS-win `[12,12,-12,-12]`, EW-win `[-12,-12,12,12]`; favourites/upsets behave correctly.
- **H2 fixed:** host flag moves with the host seat; configure works after the move, start blocked only by the genuinely open seat (verified live).
- **H3 fixed:** rubber total for 2♥ making 9 is now 140, matching duplicate/Chicago.
- **WJ (M14) probes fixed:** 1♣–1♦ opener with five diamonds now rebids 2♦; strong balanced responders over 1♣/1♦ bid 3NT with correct texts; 1♦–2♦ opener with 16 HCP bids 3♦; negative responder no longer passes strong jump rebids; penalty double vs strong 2NT gone (kept vs 1NT); weak-2♦ opener passes a min invite (3♦) and answers 2NT with 3♦; 1NT–X jump-to-3 forcing now offered and outranks XX; 1♣–X no longer suggests XX; 1NT–3♣–3♦ responder bids 3NT; 1♥–1NT–2NT responder accepts with 10 HCP; 15–17 opener after 1♣–1♥ bids 3♥; extended fuzz (300 expert + 300 friendly deals) still clean.

**Remaining / newly introduced issues found in the fix commit:**

- **N1 (regression, Medium-High). Presence broadcasts are dead.** `schedulePresenceBroadcast()` (`rooms.ts:1684-1690`) only re-arms a 250 ms timer forever — it never calls `broadcastPresence()`, which now has no callers at all. `presence:update` is therefore never emitted; directory online/room state is only as fresh as the last REST refresh, and the perpetual timer runs for the life of the process after the first presence event. Fix the timer callback to actually broadcast (debounced) and stop re-arming when nothing changed.
- **N2 (Medium). Auto-rejoin steals seats for spectators.** The store's reconnect handler re-emits `room:join {code}` with no spectator flag (`store.ts` `connect` handler); `joinRoom` then assigns any open human seat. Verified live: a spectator in a lobby with an open seat became the seated player E after reconnecting. Rejoin should preserve a remembered spectator role (send the flag the member originally used), and should not consume the 20/min join quota on ordinary reconnects.
- **N3 (Medium, regression). Gerber king responses generate illegal bids at the 4-level.** `stepsAbove()` (`slam.ts`) advances strain NT→C without incrementing level, so after king asks of 4H (`1NT–4♣–4♦–4H`), 4S (after 4H) and 4NT (after 4S) most responses are illegal bids that `legalSuggestions` filters out — verified: responder with 2 kings to a 4H/4S/4NT king ask, and with 0 kings to a 4NT ask, gets pass-only. Asks at the 5-level work. (Asker-side suggestions at every level work.)
- **N4 (Medium). Socket rate limits are bypassable by reconnecting.** Buckets are keyed by `socket.id` (`rooms.ts:191-207`) and `disconnect()` deletes the socket's entries, so the join/create/chat/invite quotas reset on every new connection — join-attempt guessing against private codes remains effectively unthrottled for a reconnect-looping client. Key limits by playerKey/IP as well.
- **N5 (Medium, conditional). Fallback Elo path is not retry-safe.** If the deployed DB lacks `apply_rated_game`, `applyRatedGame` falls back to per-player read-modify-write (`supabase.ts:346-347`); finalization retries up to 3 times, and a retry after a partial fallback application re-applies deltas to already-updated players (double-counting). It is safe only once the schema RPC is actually applied in Supabase — worth confirming in production, since the fallback also logs an error on every rated game until then.
- **N6 (Low).** `afterMinorTwoOverOne` contains an unreachable `last === '3D'` branch (`responder.ts:213`, handled at l.200). `canClaimAll()` remains exported but unused, and `isBoss` still returns true for a card whose higher honour is in a hidden hand (heuristic overclaim in hint text when a trump contract is involved is mitigated, not eliminated).
- **N7 (Low).** Home page tip is still chosen with `Math.random()` in the component body (`Home.tsx:57`), so it re-rolls on every store-driven re-render instead of once per visit.
- **N8 (Low).** Profile cache is only invalidated on `PATCH /api/me`; rating changes and registrations serve stale directory data for up to 60 s (and, with N1, nothing pushes updates anyway). The in-flight cache promise can also repopulate the cache after an invalidation that raced it.

**Re-audit fixes (N1–N8) verified:**

- **N1 fixed:** the 250 ms debounce now performs one `broadcastPresence()` and does not re-arm; a presence event schedules the next broadcast. `tests/presence.test.ts` asserts exactly one `presence:update` per burst.
- **N2 fixed:** the store rejoin sends `spectator: currentRoom.yourSeat === 'spectator'`, and the server exempts same-room reconnects from the join quota for two minutes. Regression tests cover a spectator reconnect with an open seat and a throttled reconnect.
- **N3 fixed:** `stepsAbove()` now follows normal bid order (`C < D < H < S < NT`) and increments the level after NT. King responses after 4♥, 4♠, 4NT, 5♣ and 5♦ asks are legal and tested.
- **N4 fixed:** token buckets are keyed by stable `playerKey` and IP (with 4× IP headroom) and are no longer deleted on disconnect. A reconnect-loop create/join test confirms the quota survives a new socket.
- **N5 fixed:** production does not have `apply_rated_game` installed (`PGRST202`), so the fallback is the live path. Updates now carry the pre-game rating/count, are applied with conditional `.eq()` writes, and each match caches one rating plan so finalization retries skip already-applied players. Missing-RPC logging is one-time.
- **N6 fixed:** the unreachable `3D` branch and unused `canClaimAll()` are gone; `isBoss()` only reports a card as boss when every higher honour has been played. `tests/bots.test.ts` covers hidden honours, higher cards in hand, and the trump-ruff exception.
- **N7 fixed:** the Home tip uses a lazy `useState` initializer, so it is chosen once per mount.
- **N8 fixed:** registration and rating finalization invalidate the profile cache; a revision guard prevents an in-flight scan from repopulating stale data. The race is covered in `tests/presence.test.ts`.

## Second re-audit (consensual takebacks, `b3dc999`)

Baseline: `npm run typecheck`, `npm test` (121 tests) and `npm run build` pass. N1–N8 above were independently re-verified: presence debounce now broadcasts exactly once per burst, spectator reconnect preserves the spectator role (verified live), all Gerber king-ask levels produce legal responses (verified by execution), rate buckets are keyed by playerKey + IP and survive reconnects, the Elo fallback is now CAS-guarded with a cached rating plan (production currently uses the fallback — `apply_rated_game` is not installed there), the unreachable branch/`canClaimAll` are gone, the Home tip uses a lazy initializer, and the profile cache has a revision guard.

The multiplayer takeback-consent feature (`play:undo` proposal → `play:undo:respond` votes → deadline auto-accept) was audited by code read and a live 2-human/2-bot room test:

- **Works as specified.** Proposal pauses play (all views show `controllable:false`), bots accept on 320–600 ms timers, one objection rejects for everyone and blocks the proposer until their next card (verified: objection kept the card, immediate re-proposal returned the blocked error), acceptance after replaying restores the exact pre-card snapshot (verified: trick/hand counts returned to the snapshot state).
- **Guards present:** play/claim/concede all reject while a request is open; timers are cleared on proposal so a pending bot/auto-play cannot fire mid-request; departure of the proposer withdraws (card stands), departure of a responder counts as acceptance; board advance/concede/claim/finish all clear takeback state.
- **R1 (coverage).** The feature shipped with **no automated tests** (`tests/rooms.test.ts` has no undo-consent cases) despite being the largest rooms change in the commit — the live verification above is manual only.
- **R2 (intended behaviour, not a defect).** Accepted takebacks are repeatable without limit: replay the same card → propose again → consent/deadline → repeat. Confirmed by the project owner as wanted behaviour ("multiple takebacks per deal are allowed"); only objections impose the next-card block. Listed here only so future audits do not re-report it.
- **R3 (Low).** The 45 s/12 s answer clock starts only after bot responders have accepted (`request.deadline` is set in the human-pending schedul­ing branch), so the effective deadline is proposal time + bot delays + 45 s. The client countdown likewise shows nothing during the bot phase.
- **R4 (Low).** The Concede menu entry is not disabled while a takeback is pending; the server rejects it and the modal closes with an error toast. AGENTS `hints.ts` row is also stale ("from the expert chooser" — hints now use the deterministic heuristic ranking).
- **R5 (residual).** Rate-limit buckets key on the spoofable first `x-forwarded-for` entry and on the client-supplied guest key: rotating both still resets quotas for guests (signed-in accounts are properly pinned). The Elo fallback's cached rating plan also means a profile changed concurrently between plan and apply fails all 3 retries with the same stale before-values and is then abandoned.

**Second re-audit fixes (R1–R5) verified:**

- **R1 fixed:** `tests/rooms.test.ts` now covers the takeback state machine: clock starts at proposal and auto-accepts on silence, the disconnected responder gets the 12 s clock, unanimous acceptance restores the snapshot, a replay allows a second takeback, one objection keeps the card and blocks the proposer, and play/claim/concede are rejected while a request is open. `tests/validation.test.ts` covers `play:undo:respond`; the suite is now 128 tests.
- **R3 fixed:** `undoAnswerDelay()` runs when the request is created, so `undoDeadline` is proposal time + 45 s (or 12 s with a disconnected responder) and the client countdown appears during the bot phase. Tests assert the deadline immediately after `play:undo` and the auto-accept on expiry.
- **R4 fixed:** the Concede menu entry and its confirmation button are disabled while a takeback is pending, and the stale AGENTS `hints.ts` description now matches the deterministic heuristic ranking.
- **R5 fixed as far as the fallback allows:** guest quotas now ignore the client-supplied `guestKey` and the spoofable first `x-forwarded-for` hop. The limiter prefers `CF-Connecting-IP`, otherwise the last proxy-appended hop, and applies the strict limit to the guest IP bucket (signed-in accounts keep their account bucket plus 4× IP headroom). A test rotates both the guest key and first hop and confirms the quota survives. On finalization retries, cached Elo plans are rebased against current profiles: already-applied updates stay untouched, unapplied ones get fresh conditional-write bases, and a unit test covers both cases. A direct connection that forges the Cloudflare/proxy headers can still rotate the apparent IP, and the no-RPC fallback remains non-atomic across four players — installing `apply_rated_game` is still the complete fix.

## Method & evidence

Findings were verified by reading the code and, for C1–C3, H1–H3 and M14, by executing reproductions against a locally started server (malformed `room:join` crash; four-client room inspecting defender/spectator views and `hostKey`; host seat-move start rejection) and by running the Elo/scoring/`suggestBids` functions directly on constructed hands. The DDS worker's `import("module")` build warning was checked in the built bundle and is a dead Node-only branch — not a bug.

Coverage note: the audit was split into three scopes (engine/WJ, server/shared/bots, client/configs). The delegated agents hit usage limits before reporting and their follow-up summary requests also errored with no output, so all three scopes were completed directly and are reflected above; every source file in those scopes was read (CSS checked by class-targeted greps rather than line-by-line).
