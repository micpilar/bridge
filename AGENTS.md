# AGENTS.md — Bridge repository guide for AI agents

This file is the entry point for any AI agent working in this repository. Read it before changing code. It explains what the app is, how the pieces fit together, how to run and test it, which invariants must not be broken, and where to make common changes.

> **TL;DR**
> - Mobile-first contract bridge. React 19 SPA + authoritative Fastify/Socket.IO server + shared pure TypeScript engine.
> - `src/engine` owns rules, `src/wj` owns the WJ Mini bidding system, `src/bots` owns bot play and hints, `server/` owns rooms and networking, `src/client` owns UI.
> - The server is authoritative for every call, card, score, and redacted view. Never trust the client.
> - Supabase (accounts, ratings, history) is optional. The game must work with no Supabase keys.
> - Run `npm run typecheck && npm test` before considering any change done.
> - Do not commit `.env`, `supabase.txt`, `wj_mini.pdf`, or `dist/`.

---

## 1. What this project is

**Bridge** is a mobile-first contract bridge game with:

- Full 13-trick contract bridge: auction, declarer/dummy/defenders, vulnerability, doubled contracts, claims and concessions.
- **WJ Mini** (Polish club mini chart): openings, responses, rebids, responder rebids, competitive auctions, and slam tools. Sequences outside the chart get the descriptive natural calls the engine knows, with pass always available.
- Solo play against three bots at `friendly`, `club`, or `expert` level. The expert card-play bot uses Monte Carlo simulation.
- Public/private multiplayer rooms with six-character codes, per-seat human/bot/empty configuration, host controls, reconnectable seats, spectators, chat, emotes, presence, and invitations.
- Bidding and card-play hints with rule names and bilingual explanations.
- Persistent post-match analysis using the DDS double-dummy solver in a browser Web Worker.
- Chicago, rubber, and single-deal scoring.
- Optional Supabase username/password accounts, Elo ratings, match history, achievements, and a public player directory. Guest play needs no keys.
- English/Polish UI, light/dark themes, installable PWA.
- Live app: <https://micpilar-bridge.onrender.com>

Tech stack: **React 19 + TypeScript + Vite 8 + Tailwind CSS 3 + Framer Motion + Zustand + React Router 7** on the client; **Fastify 5 + Socket.IO 4 + Supabase JS** on the server; **Vitest** for tests. Package type is `module` (ESM everywhere).

Node: use **Node 22+** (Docker uses Node 22; Render pins `24.22.1`).

---

## 2. Commands

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies. |
| `cp .env.example .env` | Create local config. Supabase values are optional. |
| `npm run dev` | Run Vite (`:5173`) and the API (`tsx watch server/index.ts`, `:7860`) together via `concurrently`. Vite proxies `/api` and `/socket.io` to `:7860`. |
| `npm run dev:client` | Vite only. |
| `npm run dev:server` | API only. |
| `npm run typecheck` | `tsc --noEmit` over `src`, `server`, `tests`, Vite configs. |
| `npm test` | `vitest run` (engine, WJ, DDS analysis, controller, players, account). |
| `npm run test:watch` | Vitest watch mode. |
| `npx vitest run tests/wj.test.ts` | Run a single test file. |
| `npm run build` | Typecheck, then build client to `dist/client`, then bundle server to `dist/server`. |
| `npm start` | `node dist/server/index.js`; serves the built client when `dist/client` exists and listens on `:7860`. |
| `npm run preview` | Vite preview of the client build. |

There is **no ESLint/Prettier config**. Match the surrounding style; `npm run typecheck` is the static gate.

---

## 3. Architecture at a glance

```text
┌──────────────────────────────── Browser ───────────────────────────────┐
│  src/client (React 19 SPA)                                             │
│  ├─ REST fetch ───────────────► Fastify routes (server/index.ts)        │
│  ├─ Socket.IO client ─────────► RoomManager (server/rooms.ts)           │
│  └─ Web Worker ───────────────► src/shared/analysis.ts + bridge-dds     │
└─────────────────────────────────────────────────────────────────────────┘
                    │ shared, pure TypeScript imported by both sides
                    ▼
┌──────────────────── Shared domain code ────────────────────────────────┐
│  src/engine   rules: cards, auction, play, scoring, match orchestration │
│  src/wj       WJ Mini bidding evaluator and explanations                │
│  src/bots     card-play AI and hint generation                          │
│  src/shared   socket protocol, controllers, account rules, analysis     │
└─────────────────────────────────────────────────────────────────────────┘
                    │ server-only persistence (optional)
                    ▼
             Supabase (profiles, games, achievements)
```

Key architectural decisions:

1. **Server-authoritative.** Every auction call, card, score, and view is computed or validated on the server. The client only sends intents (`auction:call`, `play:card`) and renders `RoomView` snapshots.
2. **Shared engine between client and server.** The same rule code powers UI hints, bot decisions, server validation, and tests. `src/engine` and `src/wj` contain no browser or server APIs.
3. **Rooms are in memory.** `RoomManager` owns `Map<code, Room>`. A restart clears rooms and live tables. Accounts, ratings, and history survive in Supabase.
4. **Solo is a real server room** with three bots, so reconnects, codes, views, and scoring use the same machinery as multiplayer. Versus-bots tables intentionally have no turn clock, keep undo open until the human's next card, and let bots accept claims automatically.
5. **Optional accounts.** Without `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`, `/api/config` reports `accountsEnabled: false`; guest play and all game features remain available.

---

## 4. Complete repository map

### Root

| Path | Purpose |
| --- | --- |
| `package.json` | Scripts and dependencies. ESM (`"type": "module"`). Version `0.1.0`. |
| `index.html` | Vite entry; mounts `src/client/main.tsx`, PWA manifest link, theme meta. |
| `vite.config.ts` | React + PWA plugin, `@` alias to `src`, dev proxy to `:7860`, output `dist/client`. PWA caches assets/fonts; the DDS worker is excluded from precache and cached on first use. |
| `vitest.config.ts` | Node environment, `tests/**/*.test.ts`, 20 s timeout (DDS tests). |
| `tsconfig.json` | Strict TypeScript, ES2022, Bundler resolution, `@/*` path alias; includes tests. |
| `tailwind.config.cjs` | Fonts (Fraunces, Manrope), CSS-variable colors, `[data-theme="dark"]` dark mode. |
| `postcss.config.cjs` | Tailwind + Autoprefixer. |
| `Dockerfile` | Multi-stage Node 22 Alpine build; runtime runs `node dist/server/index.js` on `:7860`. |
| `render.yaml` | Free Render web service in Frankfurt, build `npm ci && npm run build`, health `/api/health`. |
| `.env.example` | Documented environment template. |
| `README.md` | User-facing project description and deployment guide. |
| `AGENTS.md` | This file. |
| `.gitignore` / `.dockerignore` | Ignore `node_modules`, `dist`, `.env*`, `wj_mini.pdf`, `supabase.txt`, `reference/`, logs, coverage, editor dirs. |
| `wj_mini.pdf` | Local WJ reference. **Untracked and intentionally not redistributed** (also excluded from Docker context). Do not commit or ship. |
| `supabase.txt` | Local Supabase credentials/reference. **Untracked. Never commit or print.** |

### `src/engine` — pure rules

| Path | Purpose |
| --- | --- |
| `types.ts` | Domain types: `Seat`, `Side`, `Suit`, `Strain`, `Rank` (2–14), `Card`, `Call`, `Contract`, `Deal`, `PlayState`, `BoardState`, `MatchState`, `HandFeatures`; constants `SEATS`, `SUITS`, `STRAINS`, `SIDES`, rank/suit name maps. |
| `cards.ts` | Deck creation/shuffle/deal, seat math (`nextSeat`, `partnerOf`, `sideOf`, `opponentsOf`), vulnerability schedules, HCP/controls/shape/balanced/stopper evaluation, card helpers, card naming, trick-winner helper. |
| `auction.ts` | Auction creation, current bidder, legality (ascending bids, doubles, redoubles), completion (3 passes after a bid / 4 if all pass), contract and declarer determination, call keys/parsing/formatting. |
| `play.ts` | Play state creation (opening leader = next seat after declarer; dummy = declarer's partner), follow-suit legality, trick winner (trumps then led suit), apply card, claim/concede, trick/card queries, cloning. |
| `scoring.ts` | Duplicate scoring (`duplicateScore`) plus Chicago and rubber state machines. Contract points, overtricks, game/partscore/slam/insult bonuses, undertrick penalties, legs/games/totals. |
| `match.ts` | Match creation/advancement for `chicago` (4 boards), `rubber` (until 2 games), `single` (1 board); applies auction calls/cards/claims/concessions; passed-out redeal; scores boards; summaries; clone. |

### `src/wj` — WJ Mini bidding system

| Path | Purpose |
| --- | --- |
| `core.ts` | `BidContext`, `BidSuggestion`, `Analysis`; `analyze()` derives roles, our/opponent calls and bids, interference, opener/responder, vulnerability. Suggestion factory and helpers (`legalSuggestions`, longest suit/major, stopper, quick tricks, `chooseFrom` difficulty policy). |
| `evaluate.ts` | `evaluateHand()` enriches `HandFeatures` with 3/4-card fits, top honors, quick tricks, losers, solid minor (Gambling 3NT), two/three-suited, major/minor length. Used through `core.analyze`. |
| `opening.ts` | Opening chart: strong 2♣ (23+ or 8.5+ quick tricks), 2NT 23–24 balanced, Polish 1♣ 18–22, pre-empts, Gambling 3NT, weak twos, 1NT 15–17, five-card majors, minors, pass. |
| `responses.ts` | Responses to 1♣/1♦/1♥/1♠/1NT/2♣/2NT/3NT and weak twos, including transfers, Stayman, Gerber, invitational raises, and 1NT-X transfer-off handling hooks. |
| `rebids.ts` | Opener rebids after partner responses, strength/shape branches, jump raises, reverses, 2NT/3NT, competitive rebids. |
| `responder.ts` | Responder's second bid after opener's rebid, including pass/correct, preference, game/slam decisions, and competitive continuations. |
| `competitive.ts` | Overcalls, takeout doubles, advancing partner's takeout double, 1NT-X sequences, responder actions after interference, cue bids, stopper inquiry, penalty doubles, agreed-suit fallback. |
| `slam.ts` | Gerber (4♣ in NT contexts), Blackwood (4NT), queen/king asks, Hoyt 5-level king ask, responses and continuations. **4♣ is Gerber; 4♦ is the Texas diamond transfer** where the PDF lists both as 4♣. |
| `system.ts` | Public entry point: `suggestBids()` chooses the right branch (opening/response/rebid/competitive/slam), filters illegal calls, applies canonical meanings, adds pass fallback; `chooseBid()` for bots; `findSuggestion()`, `bidHints()`, `alertFor()`, `explainSuggestion()`. |
| `meanings.ts` | **Canonical full-system explanations.** `ONE_CLUB_MEANING`, `CALL_MEANINGS` keyed by `<our-bids-so-far>|<call>` (opening context is `opening`), `meaningContext()`, `systemicMeaning()`. Used to replace branch-specific wording when a call can mean several hand types. Currently applies only to uncontested auctions. |

### `src/bots` — card play and hints

| Path | Purpose |
| --- | --- |
| `play.ts` | Heuristic lead/follow scoring (`leadScore`, `followScore`), boss-card detection, hidden-hand sampling, Monte Carlo playout, expert chooser (24 sampled worlds after trick 3), friendly randomness, `chooseCard()`. |
| `hints.ts` | `hintCards()` ranks every legal card with the deterministic heuristic (club ranking for friendly hints) and attaches bilingual, plain-language reasons to the top 3 (cash winner, establish, low lead, partner winning, win boss, follow low, ruff, discard). |

### `src/shared` — shared contracts

| Path | Purpose |
| --- | --- |
| `protocol.ts` | Socket event maps (`ClientToServerEvents`, `ServerToClientEvents`), `RoomView`, `GameView`, `BoardView`, `PlayView`, `BoardSummary`, `RoomSummary`, `SeatConfig`, `Profile`, `PlayerEntry`, `LeaderboardEntry`, `Achievement`, `GameHistoryEntry`, `HintView`, `ChatMessage`, `SocketData`. **Add/modify events here first.** |
| `controller.ts` | `controllerForSeat()`: normally declarer plays dummy; when declarer is a bot and dummy is human, the human controls both declaring hands. |
| `account.ts` | Username pattern (3–20 chars, lowercase letters/numbers/underscore), normalization, validation, synthetic email domain and helpers. |
| `players.ts` | Public directory sort (online first, then rating, then display name) and filter by query/online. |
| `achievements.ts` | The seven achievement definitions and bilingual descriptions. |
| `analysis.ts` | DDS-backed post-match review: PBN conversion, `AnalysePlayPBN`, per-card trick deltas, best-card lookup, bilingual `explainPlay()` reasons, `analyseMatch()`. Browser-only at runtime (WASM), but unit-tested in Node. |

### `server` — authoritative API and rooms

| Path | Purpose |
| --- | --- |
| `config.ts` | Reads env: `PORT` (7860), `HOST` (0.0.0.0), Supabase URL/anon/service keys; `supabaseConfigured` boolean. |
| `index.ts` | Fastify app, REST routes (`/api/*`), static client serving with SPA fallback, Socket.IO setup and auth middleware, event wiring to `RoomManager`, listen. |
| `rooms.ts` | `RoomManager`: all room/game state, seat and host management, start/rematch/next, auction/card/claim/concede validation, undo snapshots, bot and timeout scheduling, chat, hints, invites, presence, public directory, rating/achievement finalization, room sweep. |
| `supabase.ts` | Server-side Supabase admin/auth clients; token verification, profile ensure/update, username registration (synthetic email), username sync, leaderboard, public profiles, Elo writes, game history, achievements. |
| `elo.ts` | Expected score, K-factor (40 under 20 rated games, then 24), team Elo deltas from average side ratings. |

### `src/client` — React SPA

| Path | Purpose |
| --- | --- |
| `main.tsx` | Mounts React in `StrictMode` inside `ThemeProvider` and `I18nProvider`. |
| `App.tsx` | `BrowserRouter` routes: `/`, `/rooms`, `/room/:code`, `/leaderboard`, `/players`, `/friends` (redirect to `/players`), `/profile`, `/tutorial`, `/settings`, 404; boot screen; OAuth error hash handling. |
| `store.ts` | Zustand store and **only owner of the Socket.IO connection**. Holds config, connection state, rooms, current room, profile/token, players, hint, toast, invite, auth dialog; exposes all socket/REST actions with 12 s ack timeouts. |
| `auth.ts` | Supabase client setup, session retrieval, username/email sign-in, registration via `/api/register`, sign-out, auth-change subscription. |
| `i18n.tsx` | Tiny in-context translator: `useLang()` and `t(en, pl)`; no key files. Module-level `currentLang()` for non-React code; persists `bridge.lang`; defaults from `navigator.language`. |
| `theme.tsx` | Light/dark theme via `data-theme` on `<html>`; persists `bridge.theme`; updates theme-color meta. |
| `errors.ts` | Maps known English server/Supabase errors to Polish; regexes for dynamic seat errors; unknown messages pass through. |
| `lib.ts` | UI formatting: alternating suit order, card/call/contract/vulnerability labels, seat positions, initials, avatar gradients, share links, text download. |
| `styles.css` | Tailwind layers, CSS variables for parchment/midnight themes, felt, cards, panels, animations. |
| `analysis.worker.ts` | Module worker: receives `{ key, boards }`, calls `analyseMatch()`, posts `{ key, analysis }` or `{ key, error }`. |
| `components/GameTable.tsx` | The table: seat rotation, auction box, hand rendering, legal/illegal cards, trick display, hint panel, chat, menu with claim/concede/undo, dummy takeover UI. Largest component. |
| `components/MatchSummary.tsx` | Final score, board-by-board results, auction replay, persistent DDS analysis panel (`useMatchAnalysis` spawns the worker), rematch/leave. |
| `components/LobbyRoom.tsx` | Pre-game lobby: seat cards, host seat configuration, bot levels, start button, room code/share/spectate. |
| `components/CreateRoomModal.tsx` | Room creation (name, visibility, scoring mode, bot level, seat kinds, solo). |
| `components/ChatPanel.tsx` | Chat list, emote chips, input; `ChatPreview` for compact display. |
| `components/AppShell.tsx` | Top-level layout/nav, connection state, profile shortcut, auth dialog, toasts, invite banner. |
| `components/AuthDialog.tsx` | Sign-in/sign-up dialog using username or email. |
| `components/PlayingCard.tsx` | Card faces/backs, suit colors, `CardBacks`. |
| `components/Overlay.tsx` | `Overlay`, `Modal`, `Drawer` primitives. |
| `components/Toasts.tsx` | Toast rendering. |
| `components/Timer.tsx` | `useNow`, `useCountdown`, `CountdownLine`. |
| `components/RoomRow.tsx` | Public room list row. |
| `components/Avatar.tsx` | Seed-based gradient avatar. |
| `components/Brand.tsx` | Logo/link. |
| `pages/Home.tsx` | Hero, quick play, room code join, feature cards. |
| `pages/Rooms.tsx` | Public room browser and create/join actions. |
| `pages/RoomPage.tsx` | Joins by code (or `?spectate=1`), renders `LobbyRoom` / `GameTable` / `MatchSummary` based on room status. |
| `pages/Leaderboard.tsx` | All-time/30-day Elo leaderboard from `/api/leaderboard`. |
| `pages/Players.tsx` | Public directory, online filter/search, challenge/invite links. |
| `pages/Profile.tsx` | Own profile or `/api/profile/:username`, rating, history, achievements, edit display name/username/avatar. |
| `pages/Tutorial.tsx` | In-app bridge and WJ tutorial. |
| `pages/Settings.tsx` | Display name, theme, language, seat/default preferences. |

### `tests`

| Path | Coverage |
| --- | --- |
| `engine.test.ts` | Deck/deal integrity, sorting, Chicago vulnerability, auction legality/completion/declarer, doubles/redoubles, passed-out, follow-suit, trick winners, full play, duplicate/rubber/Chicago scoring, match orchestration. |
| `wj.test.ts` | Opening chart, passed-hand openings, responses, rebids, competitive auctions, slam/Gerber, canonical meaning wording, plus a 120-deal fuzz test that every suggestion is legal and every auction completes. |
| `analysis.test.ts` | DDS review counts, verdict thresholds, bilingual reasons, touching-card equivalence, a known blunder fixture, empty-board handling. |
| `controller.test.ts` | Human-dummy takeover of a bot declarer and normal declarer/dummy control. |
| `players.test.ts` | Public directory ordering and filters. |
| `account.test.ts` | Username normalization/validation and synthetic email behavior. |

### Other

| Path | Purpose |
| --- | --- |
| `supabase/schema.sql` | Run once in Supabase SQL editor. Creates `profiles`, `games`, `user_achievements`, indexes, `updated_at` trigger, RLS policies, grants; drops legacy `friendships`. |
| `public/` | PWA icons (`icon-192.png`, `icon-512.png`, `icon.svg`, `apple-touch-icon.png`). |
| `dist/` | Generated build output. **Never edit by hand.** |

---

## 5. Domain model and rules

### Seats and sides

- Seats in turn order: `N → E → S → W` (`SEATS`).
- Sides: `NS` = North/South, `EW` = East/West.
- Suits: `S H D C` for display order; strains: `C D H S NT` for bid ordering.
- Ranks are numbers `2..14`, where `14 = A`, `13 = K`, `12 = Q`, `11 = J`.

### Auction

- Dealer starts; turns rotate clockwise.
- A bid must outrank the last bid: `level * 5 + strainIndex` where strain order is `C < D < H < S < NT`.
- Double is legal only on an opponent's last non-pass bid; redouble only on an opponent double of your side's bid.
- Auction ends after 3 consecutive passes following any bid, or 4 passes if nobody bid.
- Declarer = first player on the winning side to have bid the final strain. Their partner is dummy.
- Opening leader = seat after declarer.
- All-pass = passed-out deal: no score, same dealer redeals the same board index.

### Card play

- Must follow the led suit if possible; otherwise any card.
- Trick winner: highest trump if any trump was played; otherwise highest card of the led suit.
- Winner leads the next trick.
- Dummy is face down until the opening lead in real bridge; the UI enforces the display rule.
- A claim (`play:claim`) puts a pending claim on the table. Every other occupied seat must accept through `play:claim:respond`; any rejection clears the claim and resumes play. Acceptance awards the claimed tricks (capped at the tricks remaining) to the claiming side and the unclaimed remainder to the other side. Bots answer after a short delay; human seats must answer explicitly.
- Concede awards all remaining tricks to the other side.

### Scoring modes

`duplicateScore(contract, tricksTaken, vulnerability)` returns a signed `declarerScore` and itemized `lines` (contract points, overtricks, game/partscore bonus, slam, insult, penalties). All modes build on it.

| Mode | Behavior |
| --- | --- |
| `chicago` (default) | Fixed 4 boards. Vulnerability: board 1 none, boards 2–3 dealer's side, board 4 both. Part scores carry in `legs`; game (leg ≥ 100) adds game bonus and wipes **both** legs; unfinished part score is worth 100 after the final board. Dealer rotates each board. |
| `rubber` | Play until one side wins 2 games. Legs accumulate contract points; reaching 100 wins a game and wipes both legs; rubber bonus 700 if opponents won no game, else 500. Vulnerability is derived from games already won (`both` once each side has a game). |
| `single` | One board; signed duplicate score decides the winner; no legs/games. |

Elo is applied only when **all four seats are human and signed in** and the mode is `chicago` or `rubber`. Bots, guests, and `single` are casual. See §9.

### Match/board state

`MatchState.boards` holds every board. Only `currentBoardIndex` is active. A board moves `auction → play → scored`. `advanceMatch()` deals the next board (Chicago) or appends a new board (rubber). `single` finishes immediately. Undo uses a `structuredClone` snapshot; `clonePlayState()` exists for simulation.

**Engine functions are pure and immutable.** They return new objects; never mutate a state in place. Randomness is injected as `Rng = () => number` so tests can seed it. Production uses `defaultRng()` (crypto-backed) or `Math.random` at the room layer.

---

## 6. Server behavior (`RoomManager`)

### Room shape and identity

- A room has a six-character code from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no I/O/0/1), name, visibility, scoring mode, bot level, host, four seats, members, spectators, chat, optional `MatchState`, undo snapshot, timer, deadlines, ready seats, and a `finalized` flag.
- `playerKey` is the account ID for signed-in users, otherwise a persistent guest key. Seats are keyed by `playerKey`; `socketIds` supports multiple tabs and reconnects.
- A guest key is validated against `^[A-Za-z0-9_-]{8,64}$`; invalid/missing keys are replaced server-side. Display names are trimmed/collapsed and capped at 28 chars.
- Host must be a human seat. Host transfers on leave/disconnect when possible. Only the host can configure seats, start, or rematch.
- `versusBots` is true when exactly one seat is human.

### Lifecycle

1. `room:create` — requires at least one human seat; fills unspecified seats with bots using unique names from `BOT_NAMES`; creates host; optionally starts immediately for `solo`.
2. `room:join` — by code; reconnects an existing seat by `playerKey`, otherwise fills an open human seat, otherwise becomes a spectator. Spectators are auto-assigned if no human seat is open.
3. `room:seat` — lobby only; take an open human seat, releasing the old one.
4. `room:configure` — host only, lobby only; set a seat to `human`, `bot` (with level), or `empty`; cannot remove the host's own seat.
5. `room:start` — host only; every seat must be non-empty and every human seat filled; creates a Chicago/rubber/single match with dealer `N`.
6. `room:next` — a player marks ready after a scored board. The board advances only when **every connected human seat** is ready. Bots do not vote.
7. `room:rematch` — host only; resets chat/state and starts a new match at the table (or shows a ready table if start is no longer valid).
8. `room:leave` / `disconnect` — lobby seats are freed and empty rooms destroyed; in-game seats stay reserved for reconnects (marked disconnected).

### Timers and bots

`schedule(room)` is called after every state change and sets at most one timer:

| Situation | Delay |
| --- | --- |
| Bot to bid | 380–850 ms |
| Bot to play | 300–660 ms |
| Bot to answer a takeback | 320–600 ms (accepts) |
| Connected human to bid/play (multiplayer only) | 45 s, then auto-pass / auto-play |
| Disconnected human (multiplayer only) | 12 s, then auto-pass / auto-play |
| Human takeback answer clock (multiplayer only) | 45 s connected / 12 s disconnected, then auto-accept |
| Any human in a versus-bots game | No clock at all |

Auto-pass passes. Auto-play plays the lowest legal card. Deadlines (`auctionDeadline`, `playDeadline`, `claimDeadline`, `undoDeadline`) are sent to the client for countdowns. Always clear timers before replacing state; `finishRoom()` does this.

Bots bid through `chooseBid()` with their seat level (or room default), and play through `chooseCard()`. Bot calls store their generated explanation/alert in the auction record.

### Controllers, undo, claims

- `controllerForSeat()` (shared) decides who may act for a seat. The declarer normally plays dummy's cards. If the declarer is a bot and dummy is human, the human dummy takes over **both** declaring hands so solo play never stalls.
- `playCard` validates that the socket's seat is the controller of the seat on turn, then applies the card for `play.currentPlayer`.
- Undo keeps one `structuredClone` snapshot before the actor's card. Only the snapshot owner may undo, only on the same board while play is active. In multiplayer, another card closes/replaces the window; in versus-bots games undo remains available until a later human card replaces it.
- In multiplayer a takeback is first **proposed**. Every other occupied seat may accept or object via `play:undo:respond`; bots accept automatically. Silence auto-accepts at `undoDeadline` (45 s connected, 12 s disconnected). One objection is enough: the card stands and the proposer is blocked from proposing again until they play their next card. On full acceptance the snapshot is restored and the proposer replays. Play, claims, and concessions are paused while the request is open. Multiple takebacks per deal are allowed; `Room.undoRejected` is cleared when the proposer next plays and whenever the deal advances.
- A claim is proposed first. Every other occupied seat must accept; any rejection resumes play, and an unanswered claim is withdrawn at the claim deadline. Bots accept automatically. Conceding awards the remaining tricks to the opponents. Both clear undo.

### Views and redaction

`viewFor()` builds a per-socket `RoomView`. `buildBoardView()` includes:

- `auction` calls (with `alert`, `explanation`, `explanationPl`).
- `myHand` only for the viewer's seat during auction/play.
- `dummyHand` once play exists (the client hides it until the opening lead — see gotchas).
- `declarerHand` only for a human dummy playing a bot declarer's hand.
- `legal`, `controllable`, `canControlDummy`, `canUndo`, `undoRequest` (proposer plus accepted seats), and `canRespondToUndo` derived per viewer. While a takeback is pending, `controllable` is false for everyone.
- `allHands` only when the board is `scored` (needed for analysis).

Never send another player's private hand during live play. If you add a field, decide its redaction rule explicitly.

### Presence, directory, invitations

- Presence is tracked only for signed-in accounts (`Map<accountId, Set<socketId>>`).
- `/api/players` and `presence:update` merge Supabase profiles with live online/room state. Private rooms are reported as a state, never by code; public rooms expose their code.
- Invitations require a signed-in sender who is in the room and a signed-in online recipient; the target's sockets receive `invite:received`.
- `sweep()` runs every minute and deletes empty lobby rooms after 45 minutes and empty finished rooms after 2 hours. Public room lists exclude finished rooms.

### Finalization

`finishRoom()` marks the room/match finished, clears timers, runs `finalizeRatings()` once (`room.finalized`), broadcasts, and refreshes the lobby list. Ratings/history/achievements are only written when all four seats are human accounts, the mode is Chicago/rubber, and Supabase is configured. Otherwise casual achievements may still be granted. See §9.

---

## 7. Protocol reference

### REST (Fastify, `server/index.ts`)

| Method/path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | — | `{ ok, accounts, up }`; deployment health check. |
| `GET /api/config` | — | Supabase URL + publishable key only, `accountsEnabled`, version. |
| `POST /api/register` | — | Create username/password account. Rate-limited to 5/hour/IP. |
| `GET /api/me` | Bearer | Current profile. |
| `PATCH /api/me` | Bearer | Update `displayName`, `username`, `avatarSeed`. |
| `GET /api/leaderboard?period=all\|30d` | Optional Bearer | Top 100, plus `me` if signed in. |
| `GET /api/players` | — | Public directory with live presence. |
| `GET /api/history` | Bearer | Last 30 rated games for the user. |
| `GET /api/achievements` | Bearer | All achievements with earned timestamps. |
| `GET /api/profile/:username` | — | Public profile by handle. |
| `GET /api/rooms` | — | Public room summaries. |

In production, `dist/client` is served statically; unknown non-`/api`, non-`/socket.io` paths fall back to `index.html` for client routing.

### Socket events

Client → server (all defined in `src/shared/protocol.ts`):

| Event | Payload / ack |
| --- | --- |
| `lobby:list` | callback with `RoomSummary[]` |
| `room:create` | `{ name, visibility, scoringMode, botLevel, seats, solo? }` → `{ ok, code }` or `{ ok: false, error }` |
| `room:join` | `{ code, spectator? }` → same ack shape |
| `room:leave` | no payload |
| `room:seat` | `{ seat }` → `{ ok, error? }` |
| `room:configure` | `{ seat, kind, level? }` → `{ ok, error? }` |
| `room:start` | ack `{ ok, error? }` |
| `room:rematch` | no payload |
| `room:next` | no payload |
| `auction:call` | `{ call }` → `{ ok, error? }` |
| `play:card` | `{ card, asDummy? }` → `{ ok, error? }` |
| `play:undo` | ack `{ ok, error? }`; solo applies immediately, multiplayer opens a consent request |
| `play:undo:respond` | `{ accept }` → `{ ok, error? }` |
| `play:claim` | `{ tricks }` → `{ ok, error? }` |
| `play:claim:respond` | `{ accept }` → `{ ok, error? }` |
| `play:concede` | no payload |
| `chat:send` | `{ text, emote? }` |
| `hint:request` | callback `HintView` |
| `invite:send` | `{ playerId, code }` → `{ ok, error? }` |
| `presence:ping` | no payload |

Server → client:

| Event | Payload |
| --- | --- |
| `room:view` | Full redacted `RoomView` for that socket |
| `room:left` | — |
| `room:list` | `RoomSummary[]` |
| `room:error` | `{ code, message }` (defined; most errors use acks instead) |
| `chat:message` | `ChatMessage` |
| `invite:received` | `{ fromName, code, roomName }` |
| `presence:update` | `{ players: PlayerEntry[] }` |
| `profile:update` | `Profile` |
| `achievement:earned` | `Achievement` |
| `server:notice` | `{ text, textPl }` |

When adding an event, update `ClientToServerEvents`/`ServerToClientEvents`, wire it in `server/index.ts` and `RoomManager`, then add the store action in `src/client/store.ts`.

---

## 8. Client behavior

- Entry: `src/client/main.tsx` → providers → `App` routes → `AppShell` layout.
- `src/client/store.ts` owns the socket. `bootstrap()` fetches `/api/config`, configures Supabase auth, restores the session and profile, subscribes to auth changes, connects the socket, and refreshes the public directory. Auth changes reconnect the socket.
- `room:view` replaces the room and clears the hint. Chat messages are appended and deduped by ID. Errors are shown as localized toasts; ack calls time out after 12 s.
- Guest identity is in `localStorage` (`bridge.guestKey`, `bridge.name`); theme in `bridge.theme`; language in `bridge.lang`. Auth session persistence is handled by Supabase.
- `RoomPage` joins by code (or spectates with `?spectate=1`) and renders `LobbyRoom` while `status === 'lobby'`, `GameTable` while `playing`, and `MatchSummary` when finished.
- `GameTable` renders the viewer at the bottom and rotates partner/opponents around the felt. It must only enable actions allowed by `RoomView` (`controllable`, `legal`, deadlines, `canUndo`).
- `MatchSummary` lazily starts `new Worker(new URL('../analysis.worker.ts', import.meta.url), { type: 'module' })` and sends the finished boards (which include `allHands`).
- All user-facing copy is bilingual. Use `useLang().t(en, pl)` in React; use `currentLang()` outside React. Bidding/hint objects always carry `explanation` + `explanationPl`.
- `errors.ts` localizes known English errors for the Polish UI; add new server messages there when they can reach the user.
- PWA: `vite-plugin-pwa` auto-updates; app shell/assets are precached; DDS worker and fonts are runtime-cached. Navigation fallback excludes `/api` and `/socket.io`.

---

## 9. Accounts, ratings, achievements (Supabase)

### Setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` once (creates tables, RLS, grants; drops `friendships`).
3. Enable Email auth. No SMTP or confirmation email is required.
4. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` in `.env` (or host secrets).
5. Restart. `/api/health` should report `"accounts": true`.

Without all three keys, accounts, leaderboard, history, achievements persistence, and the public directory are disabled; the game still works fully as a guest.

### Account model

- Users register with a username and password through `POST /api/register`.
- Supabase still requires an email-shaped login. The server creates a **confirmed** user with a synthetic, non-deliverable address: `u_<username>@players.micpilar-bridge.onrender.com`.
- The client signs in directly with Supabase Auth using the same synthetic address (or a real email for legacy email accounts).
- The server uses the service-role key for user creation, profile writes, ratings, history, and achievements. **The service-role key must never reach the browser.** `/api/config` returns only the URL and publishable/anon key.
- Changing a username updates the hidden synthetic login email; legacy real-email accounts are left alone.
- Usernames: lowercase `[a-z0-9_]`, 3–20 chars. Display names up to 28 chars.

### Elo

`server/elo.ts`:

- Expected score: `1 / (1 + 10^((opponentRating - rating) / 400))`.
- Team rating = average of the two side players.
- K = 40 while `gamesRated < 20`, then 24.
- Actual = 1 (win), 0 (loss), 0.5 (tie); delta rounded; rating floor 100.
- Applied only when all four seats are human accounts, mode is Chicago/rubber, match is finished, and Supabase is configured. Each rated player's `games_rated` increments.
- `recordGameHistory()` stores mode, scores, winner, player IDs, deltas, and timestamp. Rating eligibility lives entirely in `RoomManager.finalizeRatings()`.

### Achievements

Defined in `src/shared/achievements.ts`: `first_game`, `first_win`, `rated_game`, `slam`, `doubled_game`, `shutout`, `regular`. `achievementCodesForMatch()` derives board-based badges (slam, doubled game, and a clean sheet from per-board opponent scores); the server adds profile-based badges. `awardAchievements()` inserts only new codes and returns them so the server can emit `achievement:earned`.

---

## 10. Post-match analysis (DDS)

- `bridge-dds` is an Apache-2.0 JS/WASM wrapper around Bo Haglund and Sören Hein's DDS solver. It runs **only in the browser** in `analysis.worker.ts`; cards are never sent to a third party.
- `analyseMatch(boards)` requires scored boards with `allHands` and a completed play. It converts each position to PBN and calls `AnalysePlayPBN` to get the double-dummy trick count before/after every card.
- A card is reviewed only when there were at least two legal choices. A positive trick loss becomes `mistake` (1 trick) or `blunder` (2+).
- `bestCardFor()` asks the solver for the best card; equivalent touching cards score identically and are intentionally never flagged against each other.
- Explanations are generated by `explainPlay()` with bridge motifs (partner already winning, cheap win, ruff/overruff, discard, opening-lead purpose) and both English and Polish text.
- The worker is loaded lazily on the summary screen and cached by the PWA on first use. Tests call the Node/WASM path directly with a 20 s timeout.

If analysis is failing, check that the played board is `scored`, `allHands` is present, the worker asset is reachable, and the DDS package loads. Failures are contained per board.

---

## 11. WJ Mini engine in detail

### Pipeline

```text
suggestBids(ctx)
  → analyze(ctx)                         // roles, our/opp bids, interference
  → branch:
      no bids yet                      → openingSuggestions
      our first call                    → takeout advance / overcall / opening
      current role = opener             → slam / stopper answer / opener rebid / competitive rebid
      current role = responder          → slam / takeout advance / response / responder rebid
  → drop NT without stopper vs their suit
  → add penalty double if available
  → push default pass (priority 60)
  → legalSuggestions()                   // legality, sort by priority, dedupe by call
  → systemicMeaning() replacement        // canonical full-system wording
```

- `priority`: lower is better. `legalSuggestions()` sorts by priority ascending, then confidence descending, and dedupes by `callKey`.
- `rule`: stable machine-readable rule ID (e.g. `1NT-2D-transfer-hearts`, `gerber-2-3`). Preserve existing IDs; tests and explanations rely on them.
- `explanation` / `explanationPl`: always both, always user-ready. Never leave one empty.
- `alert`: whether the call is alertable in the WJ sense; stored on each auction call by `alertFor()`.
- Fallbacks: sequences outside the chart use sound natural bridge and are labeled as natural/off-chart. `suggestBids()` always guarantees at least a pass.

### Branch modules

| File | Handles |
| --- | --- |
| `opening.ts` | 1♣ Polish (12–17 with clubs/no five-card suit, or 18–22 any), 1♦/1M/1NT, 2♣ strong, 2NT 23–24, weak twos (D/H/S only; never six-card clubs), 3-level/4-level pre-empts, Gambling 3NT, pass. |
| `responses.ts` | Responses to each opening including transfers (1NT/2NT), Stayman, Gerber, raises, invitational 2NT/3NT, weak-two asks. |
| `rebids.ts` | Opener's rebid after partner's response: minimum/strong branches, raises, reverses, NT rebids, competitive decisions. |
| `responder.ts` | Responder's second call after opener's rebid: preference, pass/correct, game/slam, competitive. |
| `competitive.ts` | Overcalls, takeout doubles, advancing partner's double, 1NT-X (transfers/Stayman off), cue bids, stopper inquiry, penalty doubles, agreed-suit fallback. |
| `slam.ts` | Gerber (4♣ in NT contexts), Blackwood (4NT), Gerber king ask, Blackwood queen/king continuations, Hoyt 5-level king ask. **4♣ = Gerber, 4♦ = Texas diamonds**; this resolves the PDF's duplicate 4♣ listing and is documented in hints. |
| `meanings.ts` | Canonical explanations keyed by `<our-bids-so-far>|<call>`; `opening` for the first call. Covers ambiguous calls produced by multiple strength/shape branches. Currently only uncontested auctions (`meaningContext()` returns null when interference exists). |

### Adding or changing a bid

1. Add/change the candidate in the appropriate branch module.
2. Give it a unique, stable `rule` and complete EN/PL text.
3. If the same call is reachable from multiple branches with different meanings, add a canonical entry to `CALL_MEANINGS` (and use `ONE_CLUB_MEANING` for the Polish 1♣).
4. Verify `alert` is correct; the server stores `alertFor()` metadata on the call.
5. Add a focused test in `tests/wj.test.ts` with a representative hand/auction, and keep the 120-deal legality fuzz green.
6. Run `npm run typecheck && npm test`.

### Bot difficulty policy (`chooseFrom`)

- `friendly`: 55% top suggestion, otherwise random from the top 3.
- `club`: 75% top suggestion, otherwise the second.
- `expert`: always the top suggestion.

`chooseBid()` uses `ctx.difficulty` (seat level or room default). Card-play difficulty is separate in `src/bots/play.ts`.

---

## 12. Bots and hints

- `chooseCard(state, seat, { level, rng })` requires that it is `seat`'s turn.
- Heuristic play scores legal cards:
  - Leads: cash bosses, trump control, length, partner/dummy suits, low-from-length vs sure winners.
  - Follows: don't overtake partner, win as cheaply as possible, third-hand high, ruff only when useful, otherwise discard cheaply.
- `friendly` adds noise and picks a random alternative 20% of the time.
- `expert` samples 24 hidden-hand layouts once at least 3 tricks have been played and at least 2 tricks remain, plays each candidate through a heuristic playout, and picks the best average.
- `hintCards()` uses the expert choice plus the next legal alternatives and attaches rule-based explanations. The server's `hint` handler returns up to 4 bid suggestions or 3 card hints; it checks turn/controller first.
- Bot play in rooms is always server-side and delayed by timers; never move bot decisions into the client.

---

## 13. Testing and quality gates

- `npm run typecheck` must pass. It checks `src`, `server`, `tests`, and Vite configs.
- `npm test` must pass. The DDS tests load WASM and can take a while; Vitest timeout is 20 s.
- `tests/wj.test.ts` includes a fuzz test over 120 random deals: every suggestion must be legal and every auction must complete. Keep this green when touching bidding.
- Engine tests use a seeded LCG (`seededRng`) for deterministic deals. Do not introduce `Math.random` into engine code under test.
- When fixing a bug, add the smallest focused regression test in the matching file.
- No lint/format script exists; follow existing formatting (2 spaces, single quotes, semicolons, named exports, type-only imports where appropriate).

---

## 14. Invariants and conventions (read before editing)

1. **Immutability.** `src/engine` and `src/wj` functions return new state; never mutate input objects/arrays. `RoomManager` replaces `room.match` with function results.
2. **Server authority.** All legality, turn, controller, scoring, and redaction checks happen on the server. The client may only render server views and send intents.
3. **Redaction.** Never include another seat's live hand in a view. `allHands` is only for `scored` boards. Re-check any new view field.
4. **Controller rules.** Use `controllerForSeat()` rather than re-implementing dummy/declarer logic. A human dummy controls a bot declarer's side; defenders always control themselves.
5. **Bilingual output.** Every suggestion/hint/UI string has EN and PL. If you add an error message, add its Polish mapping when it can surface in the UI.
6. **Rule IDs are API.** Keep `rule` strings stable; tests and alert explanations use them.
7. **Canonical meanings.** If a call can arise from multiple hand types, do not let one branch's wording masquerade as the full agreement. Add it to `CALL_MEANINGS`.
8. **Timers.** Clear before rescheduling/replacing (`clearTimer`), and clear on finish/leave/rematch. Deadlines are advisory for the client; the server timer is authoritative.
9. **RNG.** Inject `Rng` in engine/test code; use `Math.random` only at the room/server boundary. `defaultRng()` uses Web Crypto when available.
10. **Optional Supabase.** Never make core gameplay, guest play, or typecheck depend on Supabase configuration. Handle all Supabase failures gracefully.
11. **Secrets.** Service-role key is server-only. Never expose it in `/api/config`, client code, logs, docs, or commits. Do not read/print `supabase.txt`.
12. **Licensing/credit.** WJ Mini by Sławomir Maciejewski; `wj_mini.pdf` is reference-only and not redistributed. `bridge-dds` is Apache-2.0. Preserve README attribution.
13. **Generated files.** Do not edit `dist/`, `node_modules/`, or `package-lock.json` by hand.
14. **Protocol changes.** Update `src/shared/protocol.ts`, server wiring, client store, and tests together. Socket event names and ack shapes are the contract.
15. **No new runtime dependencies without need.** Prefer the existing stack (Zustand for client state, Socket.IO, Fastify, Zod is available but currently lightly used).

---

## 15. Recipes for common changes

### Add a REST endpoint

1. Add the route in `server/index.ts` (use `authFromRequest` for Bearer auth; return `{ error }` with an appropriate status on failure).
2. Add any Supabase helper in `server/supabase.ts`.
3. Call it from `src/client/store.ts` via `fetchJson` (or a direct fetch in `auth.ts` when pre-token).
4. Add the Polish error mapping in `src/client/errors.ts` if users can see it.
5. Test the helper logic where practical.

### Add a socket action/event

1. Add the event + payload/ack to `src/shared/protocol.ts`.
2. Implement a `RoomManager` method with authoritative validation; never trust seat/identity from the payload.
3. Wire it in `server/index.ts`.
4. Add the store action/ack Promise in `src/client/store.ts` and call it from the UI.
5. Broadcast a fresh `room:view` after state changes; call `schedule(room)` when turn flow changes.

### Add a page

1. Create `src/client/pages/YourPage.tsx` and export a named component.
2. Add a route in `src/client/App.tsx` inside `AppShell`.
3. Add navigation in `src/client/components/AppShell.tsx` if it belongs in the header/bottom nav.
4. Use `useLang().t(en, pl)` and existing `panel`/`btn`/`chip` classes and CSS variables.
5. Keep mobile-first touch targets and test both themes/languages.

### Change scoring

1. Change `src/engine/scoring.ts` (keep `duplicateScore` as the base).
2. Update `src/engine/match.ts` state transitions and `RoomManager` finalization if rating criteria change.
3. Update tests in `tests/engine.test.ts` and any README text.
4. Do not change stored results retroactively; `games` rows are historical.

### Add an achievement

1. Add the definition to `src/shared/achievements.ts` (code, EN/PL name/description).
2. Award it in `RoomManager.finalizeRatings()` / `matchAchievements()` and emit `achievement:earned`.
3. Ensure `awardAchievements()` dedupes; the UI already displays newly earned achievements.
4. Add a test if the condition is non-trivial.

### Debug a room

- `RoomManager.debugRooms()` returns the room count (not exposed over HTTP).
- Add temporary structured logging in `server/rooms.ts` around `schedule`, `applyPlay`, or `finishRoom`; remove it before committing.
- Reproduce with a solo room first (three bots) — it exercises the same room, timer, controller, and view code as multiplayer.

---

## 16. Gotchas and non-obvious behavior

- **Dummy hand visibility:** `buildBoardView()` includes `dummyHand` as soon as `play` exists, before the opening lead. The UI hides it until the lead; if you need the server to enforce secrecy, gate `dummyHand` on `currentTrick.length > 0` or the first card being played.
- **Dummy layout:** `DummyHandCards` always renders four suit stacks in `S H D C` order (including a dashed placeholder for a void), with compact rank+suit corners. `.table-dummy-slot` reserves the full height before and after the lead.
- **`dummyHand` vs `declarerHand`:** `declarerHand` is only populated for a human dummy controlling a bot declarer. Do not send the bot declarer's hand to defenders.
- **Claims:** `RoomManager.claim()` only proposes the claim (`proposeClaim`). `RoomManager.respondToClaim()` records each seat's answer and calls `resolveClaim()` once every other occupied seat accepted, or immediately on rejection. `room.claimAccepted` is reset when a claim starts, is rejected, or the board advances.
- **Single mode:** finishes after one board and is never rated. Its `scores` are a signed zero-sum pair, unlike Chicago/rubber totals.
- **Passed-out:** the board is replaced with a fresh deal at the same index and same dealer; no result/score is recorded.
- **Vulnerability:** Chicago is fixed per board index; rubber depends on games won; single is always `none`.
- **`Contract.doubled`:** `0` none, `1` doubled, `2` redoubled. `contractToString` renders `X`/`XX`.
- **`score` sign:** `BoardResult.score` is the declarer's signed score (negative when down). UI and match totals treat it accordingly; in single mode the sign decides the winner.
- **Priority/order:** `BidSuggestion.priority` is lower-is-better. The default pass has priority 60 so descriptive calls outrank it. `legalSuggestions()` dedupes by call key after sorting.
- **Canonical meanings only without interference:** `meaningContext()` returns null if opponents bid, so competitive explanations come from the branch modules and fallbacks.
- **4♣/4♦ ambiguity:** 4♣ is Gerber; 4♦ is Texas diamonds. Hints explain the choice.
- **Weak twos:** only diamonds/hearts/spades. A six-card club suit is never a weak two (2♣ is strong).
- **Polish 1♣ is ambiguous:** every explanation must disclose all three hand types; use `ONE_CLUB_MEANING` rather than a branch-specific sentence.
- **`systemicMeaning` substitution:** it replaces `explanation`/`explanationPl` and may set `alert`, but leaves the call and priority untouched.
- **Undo in solo:** remains available after bot replies until the human's next card replaces the snapshot. In multiplayer it first becomes a consent request; another card closes the window, and an objection blocks the proposer until their next play. Silence accepts at `undoDeadline`, unlike a claim, which is withdrawn.
- **Spectators:** they receive views with no `myHand`; they cannot bid, play, claim, concede, undo, or get ready.
- **`?spectate=1`:** it only requests a spectator seat for a newcomer. A player who already owns a seat is reattached to that seat, so a watch link cannot silently disconnect them mid-deal.
- **Ready flow:** every **connected** human must press next; disconnected humans are excluded. A disconnect can therefore unblock advancement.
- **Chat limits:** server keeps the last 200 messages; `RoomView` sends the last 60; the client keeps up to 80. IDs are random and deduped client-side.
- **Presence:** only signed-in accounts appear in the directory/presence; guests are invisible there. Public rooms advertise their code, private rooms only a boolean.
- **Rating eligibility lives in `RoomManager.finalizeRatings()`** (all seats human + all have `accountId` + Chicago/rubber + Supabase). Do not infer it from a match-level helper.
- **Two `supabaseConfigured` exports** exist (`server/config.ts` and re-exported from `server/supabase.ts`); they refer to the same boolean.
- **`src/wj/evaluate.ts`** is used indirectly through `core.analyze()`; individual helpers are exported for tests/future rules but not all are imported elsewhere.
- **PWA worker cache:** the DDS worker is deliberately excluded from precache; first analysis requires a network fetch of the worker asset.
- **Build order:** `npm run build` runs typecheck first; a type error blocks both builds. `dist/client` must exist for the production server to serve the SPA.

---

## 17. Environment and deployment

### Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | Server port, default `7860`. |
| `HOST` | Bind host, default `0.0.0.0`. |
| `SUPABASE_URL` | Optional Supabase project URL. |
| `SUPABASE_ANON_KEY` | Supabase publishable/anon key (safe for browser config). |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase secret/service-role key. **Server only.** |

### Local

```bash
npm install
cp .env.example .env
npm run dev
# client: http://localhost:5173
# api:    http://localhost:7860
```

Production build:

```bash
npm run build
npm start
# http://localhost:7860
```

### Render

`render.yaml` defines a free native Node web service in Frankfurt, branch `main`, build `npm ci && npm run build`, start `npm start`, health `/api/health`. Set the three Supabase values when prompted or leave them blank. The free instance sleeps after 15 minutes without HTTP/WebSocket traffic; the next request takes a few seconds. Disk is ephemeral: restarts clear in-memory rooms/tables; accounts/ratings/history stay in Supabase.

### Docker

```bash
docker build -t bridge .
docker run --rm -p 7860:7860 --env-file .env bridge
```

The image builds client + server and runs `node dist/server/index.js`; it exposes `7860` and does not set a non-root `USER` (the Node base image default applies).

### Supabase

Run `supabase/schema.sql`, enable Email auth, set the three env values, restart, confirm `/api/health` reports `"accounts": true`. There is no email-recovery flow; username accounts use synthetic emails. If you add recovery, configure Auth URL settings and SMTP.

---

## 18. Current working-tree state (at time of writing, 2026-12-12)

The repository is a git repo. Recent commits focus on table UX, post-match analysis, public directory, and one-tap play/undo. **Uncommitted work** exists:

- New: `src/wj/meanings.ts` — canonical explanation layer.
- Modified: `src/wj/competitive.ts`, `opening.ts`, `responder.ts`, `responses.ts`, `slam.ts`, `system.ts`, `tests/wj.test.ts`.
- The change replaces branch-specific explanations with full-system meanings where a call is ambiguous, and adds tests for 1♣, 2NT continuations, 3♥/3NT rebids, weak-two 2NT, and the 5♦ Gerber response.

Treat this as in-progress user work: preserve it, extend it rather than reverting, and run `npm run typecheck && npm test` before committing. Do not commit `.env`, `supabase.txt`, `wj_mini.pdf`, or `dist/`.

Untracked/intentionally ignored: `.env`, `supabase.txt`, `wj_mini.pdf`, `reference/`, `dist/`, `node_modules/`.

---

## 19. Glossary

| Term | Meaning |
| --- | --- |
| **WJ Mini** | Polish club mini convention card by Sławomir Maciejewski; the bidding system implemented in `src/wj`. |
| **Polish 1♣** | Ambiguous opening: 12–17 with clubs/no five-card suit, or 18–22 any shape. Alertable. |
| **Negative 1♦** | Response to 1♣ showing 0–6 HCP (fewer than 3 controls after 2♣). |
| **Transfer / Texas** | 1NT/2NT response showing a long suit; partner completes the transfer. |
| **Stayman** | 2♣/3♣ asking for a four-card major. |
| **Gerber / Blackwood** | Ace asks (4♣ in NT contexts / 4NT); king asks follow. |
| **Hoyt** | Five-level king ask after a Blackwood response. |
| **Leg** | Contract points accumulated toward a game in rubber/Chicago. |
| **Game** | Leg reaching 100+; adds game bonus and resets both legs. |
| **Partscore** | A made contract below game; carries in Chicago/rubber. |
| **Dummy** | Declarer's partner; their hand is exposed and normally played by declarer. |
| **Controller** | The seat allowed to choose the card for the seat on turn (see `controllerForSeat`). |
| **DDS** | Double-dummy solver used for post-match analysis. |
| **Runout / passed out** | All four players pass; no contract, redeal. |

---

## 20. Where to look first

| Task | Start here |
| --- | --- |
| Rules/scoring bug | `src/engine/auction.ts`, `play.ts`, `scoring.ts`, `match.ts` |
| Bidding suggestion/explanation | `src/wj/system.ts`, the relevant branch module, `src/wj/meanings.ts` |
| Bot play/hint | `src/bots/play.ts`, `src/bots/hints.ts` |
| Room/turn/timer bug | `server/rooms.ts` (`schedule`, `botBid`, `botPlay`, `applyPlay`, `checkReady`) |
| Socket/REST contract | `src/shared/protocol.ts`, `server/index.ts`, `src/client/store.ts` |
| Table UI | `src/client/components/GameTable.tsx` |
| Lobby/room setup | `src/client/components/LobbyRoom.tsx`, `CreateRoomModal.tsx` |
| Post-match analysis | `src/client/components/MatchSummary.tsx`, `src/shared/analysis.ts`, `analysis.worker.ts` |
| Accounts/Elo/history | `server/supabase.ts`, `server/elo.ts`, `src/client/auth.ts`, `supabase/schema.sql` |
| i18n/theme | `src/client/i18n.tsx`, `theme.tsx`, `errors.ts`, `styles.css` |
| Tests | `tests/*.test.ts`; add regressions beside the relevant suite |

When in doubt: read the matching test file first, keep the engine pure, validate on the server, and update all four layers (engine/protocol/server/client) together.
