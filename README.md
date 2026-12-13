# Bridge

A complete, mobile-first contract bridge table with **WJ Mini**, three levels of bots, public and private multiplayer rooms, bidding and card-play coaching, English/Polish UI, dark mode, a public player directory, spectators, chat, Elo ratings, and achievements.

**Play:** [https://micpilar-bridge.onrender.com](https://micpilar-bridge.onrender.com)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/micpilar/bridge)

![Bridge](public/icon-512.png)

## What is included

- **Full contract bridge** — 13 tricks, dummy, declarer and defender play, vulnerable scoring, doubled contracts, claims and concessions.
- **WJ Mini** — the Polish club mini chart implemented across opening bids, responses, rebids, responder logic, competitive auctions, and slam tools. Sequences that the chart does not define are handled conservatively: the coach offers the descriptive calls it knows and always allows pass rather than inventing a convention.
- **Solo against three bots** — Friendly, Club, or Expert. The Expert bot uses Monte Carlo simulation for card play.
- **Multiplayer rooms** — public or private six-letter codes, per-seat human/bot/empty setup, host controls, reconnectable seats, live public presence, spectators, chat, and emotes.
- **Bidding and play hints** — ranked suggestions with rule names and plain-language explanations in English and Polish. Alerted calls store their full explanation for later review.
- **Post-match analysis** — a persistent card-by-card review uses a double-dummy solver to compare every played card with the best legal card, lists the mistakes and blunders that cost tricks for all players or a selected seat, and explains why the recommended card does better.
- **Scoring** — Chicago (default), rubber, and single-deal. Chicago carries partscores, rotates vulnerability across four boards, and settles an unfinished partscore at the end.
- **Optional accounts** — Supabase username/password accounts with no email required, Elo leaderboards, match history, achievements, a public player directory, and direct invitations. Guest play works without any keys.
- **Polish / English** interface and warm parchment / midnight themes.
- **Installable PWA** with large touch targets and a seat-rotated table built for one thumb.

## Scoring and ratings

Chicago is the default: four deals, with vulnerability set to none on board 1, the dealer's side on boards 2–3, and both on board 4. Part scores carry between deals; a game wipes both sides' part scores; an unfinished part score is worth 100 at the end.

Rubber bridge plays until one side wins two games. Single-deal mode scores one board and finishes.

Elo is updated only when all four seats are signed-in humans and the match is Chicago or rubber. Bots never change a rating. Guests and bot games are casual.

## The table

The auction starts with the dealer and each call must outrank the previous bid. Three passes end the auction (four if nobody bid). The first player on the declaring side to name the final strain becomes declarer; their partner's hand is dummy.

During play, the table draws you at the bottom, partner at the top, and opponents on the left and right. Dummy stays face down until the opening lead; when an opponent is dummy, the revealed hand sits in that player’s side column instead of the middle of the felt. Every seat keeps its most recent call visible beside the player. Legal cards are highlighted, illegal cards are dimmed, and the trick winner is shown before the next lead. The Hint button ranks legal plays and explains the choice. Claim and Concede are in the table menu.

## WJ Mini credit

WJ Mini is the work of **Sławomir Maciejewski**. The supplied `wj_mini.pdf` is used as a local reference only; it is **not** redistributed in this repository, the Docker image, or the live app. The implementation is an original code interpretation of the mini chart. System names and terminology remain credited to their author.

The 2NT continuation chart lists 4♣ twice, once as Gerber and once as diamonds. Bridge resolves this by using **4♣ as Gerber** and **4♦ as Texas diamonds**, and documents the choice in the in-game hints.

## Double-dummy analysis credit

Post-match analysis uses [bridge-dds](https://github.com/bookchris/bridge-dds-js), an Apache-2.0 JavaScript/WASM wrapper around Bo Haglund and Sören Hein's DDS double-dummy solver. The solver runs locally in a Web Worker; cards are not sent anywhere for analysis.

## Tech

- React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, Zustand
- Fastify, Socket.IO, authoritative in-memory rooms
- Shared engine, WJ Mini evaluator, bot AI, and hints between client and server
- Supabase (optional) for auth, public profiles, Elo, history, and achievements
- Vitest for engine and system tests

The server is authoritative for every auction call, card, score, and redacted view. Solo play is a real server room with three bots, so codes, views, reconnects, and scoring use the same machinery as multiplayer. Versus-bots tables deliberately have no turn clock, keep undo available until your next card, and let bots accept claims automatically. At human tables a takeback is a proposal: every other player may accept or object, silence auto-accepts when the clock runs out, and one objection keeps the card on the table and blocks the proposer from asking again until their next turn. Players may take back more than once per deal.

## Local development

```bash
npm install
cp .env.example .env
npm run dev
```

The Vite client runs on `http://localhost:5173` and proxies `/api` and `/socket.io` to the server on `http://localhost:7860`. A production build is:

```bash
npm run build
npm start
```

Open `http://localhost:7860`.

### Environment

| Variable | Purpose |
| --- | --- |
| `PORT` | Server port (default `7860`) |
| `SUPABASE_URL` | Optional Supabase project URL |
| `SUPABASE_ANON_KEY` | Supabase publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase secret/service-role key, server only |

Without the three Supabase values, accounts and the public player directory are disabled; everything else still works. The service-role key must never be exposed to the browser. `/api/config` intentionally returns only the URL and publishable key.

## Supabase setup (optional)

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL editor. It creates public profiles, games, and achievements, enables RLS, and grants the server role access. It also drops the legacy `friendships` table; the friends system has been replaced by a public player directory.
3. Enable **Email** auth. New accounts use a username and password, so no confirmation email or SMTP setup is required. The server creates a confirmed Supabase user behind a synthetic internal address and stores the username in the profile. Existing email/password accounts can still sign in with their email.
4. Put the project URL, publishable key, and secret key into `.env` (or the hosting provider's secrets).
5. Restart the server. `/api/health` reports `"accounts": true`.

If you later add email recovery, configure **Auth → URL Configuration** with the deployed origin and add custom SMTP. The current app has no email-recovery flow.

The client signs in directly with Supabase Auth. Account creation and all profile, rating, and history writes go through the Fastify server with the service-role key. The public player directory is read through `/api/players`, so the browser never queries other players' profile rows directly.

## Deploying to Render

The repository includes [`render.yaml`](render.yaml) for a free Render Blueprint. The live deployment runs as a native Node web service in Frankfurt, which keeps WebSockets working without Docker.

1. Open the [Deploy to Render](https://render.com/deploy?repo=https://github.com/micpilar/bridge) link and sign in with GitHub. No card is required for the free plan.
2. Review the `micpilar-bridge` service. Enter `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` when prompted, or leave them blank to run without accounts.
3. Approve the Blueprint. Render installs dependencies, builds the client and server, and starts `node dist/server/index.js`.
4. The health check is `/api/health`; the public URL is shown on the service page.

The free instance sleeps after 15 minutes without HTTP or WebSocket traffic. The next request takes a few seconds to wake it. The disk is ephemeral, so a restart clears in-memory rooms and live tables; accounts, ratings, and match history remain in Supabase.

The included `Dockerfile` still works for any Docker host. It builds the client and server and listens on port `7860`:

```bash
docker build -t bridge .
docker run --rm -p 7860:7860 --env-file .env bridge
```

Hugging Face Docker Spaces now require a paid PRO subscription, so the free deployment path is Render. Static Spaces cannot run the authoritative Socket.IO server.

## Tests

```bash
npm test
npm run typecheck
```

## Repository notes

- `wj_mini.pdf`, `supabase.txt`, and `.env` are intentionally untracked.
- The PDF is not part of the build context (see `.dockerignore`).
- The app stores guest identity, theme, language, and defaults in `localStorage`.

## Attribution

Built with **OpenCode** using **DeepSeek V4.1 Flash Free**.

WJ Mini system and terminology by **Sławomir Maciejewski**.

## License

MIT for the application code. WJ Mini remains the intellectual work of its author; the referenced PDF is not redistributed.
