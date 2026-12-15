import 'dotenv/config';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { Server as SocketServer } from 'socket.io';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config, supabaseConfigured } from './config';
import { RoomManager } from './rooms';
import { replyAck, safeAck, safeNoAck } from './socket-ack';
import { trustedAddress } from './address';
import {
  ensureProfile,
  findProfileByUsername,
  gameHistory,
  getProfile,
  leaderboard,
  leaderboardRank,
  registerUsernameAccount,
  supabaseConfigured as accountsEnabled,
  syncLoginUsername,
  updateProfile,
  usernameAvailable,
  verifySupabaseToken,
  earnedAchievements
} from './supabase';
import { normalizeUsername, usernameProblem, syntheticEmailForUsername } from '../src/shared/account';
import {
  auctionCallSchema,
  chatSendSchema,
  inviteSendSchema,
  playCardSchema,
  playClaimRespondSchema,
  playClaimSchema,
  playUndoRespondSchema,
  roomConfigureSchema,
  roomCreateSchema,
  roomJoinSchema,
  roomSeatSchema
} from './validation';
import type {
  ClientToServerEvents,
  LeaderboardEntry,
  ServerToClientEvents,
  SocketData,
  Profile
} from '../src/shared/protocol';

const app = Fastify({ logger: false, trustProxy: true });

interface AuthInfo {
  accountId?: string;
  profile?: Profile;
  displayName: string;
}

function bearer(request: { headers: Record<string, unknown> }): string | null {
  const value = request.headers.authorization;
  if (typeof value !== 'string') return null;
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? null;
}

async function authFromRequest(request: { headers: Record<string, unknown> }): Promise<AuthInfo | null> {
  const token = bearer(request);
  if (!token) return null;
  const user = await verifySupabaseToken(token);
  if (!user) return null;
  const profile = await ensureProfile(user.id, user.email, user.displayName);
  if (!profile) return null;
  return { accountId: user.id, profile, displayName: profile.displayName };
}

const registrationWindow = new Map<string, { count: number; resetAt: number }>();
const REGISTRATION_LIMIT = 5;
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;

function registrationAllowed(ip: string): boolean {
  const now = Date.now();
  if (registrationWindow.size > 500) {
    for (const [key, entry] of registrationWindow) {
      if (entry.resetAt <= now) registrationWindow.delete(key);
    }
  }
  const entry = registrationWindow.get(ip);
  if (!entry || entry.resetAt <= now) {
    registrationWindow.set(ip, { count: 1, resetAt: now + REGISTRATION_WINDOW_MS });
    return true;
  }
  if (entry.count >= REGISTRATION_LIMIT) return false;
  entry.count += 1;
  return true;
}

const leaderboardWindow = new Map<string, { count: number; resetAt: number }>();
const LEADERBOARD_LIMIT = 60;
const LEADERBOARD_WINDOW_MS = 60_000;
const LEADERBOARD_CACHE_MS = 30_000;
const leaderboardCache = new Map<'all' | '30d', { at: number; entries: LeaderboardEntry[] }>();

function leaderboardAllowed(ip: string): boolean {
  const current = Date.now();
  if (leaderboardWindow.size > 1000) {
    for (const [key, entry] of leaderboardWindow) {
      if (entry.resetAt <= current) leaderboardWindow.delete(key);
    }
  }
  const entry = leaderboardWindow.get(ip);
  if (!entry || entry.resetAt <= current) {
    leaderboardWindow.set(ip, { count: 1, resetAt: current + LEADERBOARD_WINDOW_MS });
    return true;
  }
  if (entry.count >= LEADERBOARD_LIMIT) return false;
  entry.count += 1;
  return true;
}

async function cachedLeaderboard(period: 'all' | '30d'): Promise<LeaderboardEntry[]> {
  const hit = leaderboardCache.get(period);
  if (hit && Date.now() - hit.at < LEADERBOARD_CACHE_MS) return hit.entries;
  const entries = await leaderboard(period);
  leaderboardCache.set(period, { at: Date.now(), entries });
  return entries;
}

app.get('/api/health', async () => ({ ok: true, accounts: accountsEnabled, up: process.uptime() }));

app.get('/api/config', async () => ({
  supabaseUrl: config.supabaseUrl,
  supabaseAnonKey: config.supabaseAnonKey,
  accountsEnabled,
  version: '0.1.0'
}));

app.post('/api/register', async (request, reply) => {
  if (!accountsEnabled) return reply.code(503).send({ error: 'Accounts are not configured on this server.' });
  const address = trustedAddress(
    request.headers as Record<string, string | string[] | undefined>,
    request.raw.socket.remoteAddress ?? request.ip
  );
  if (!registrationAllowed(address)) {
    return reply.code(429).send({ error: 'Too many new accounts from this connection. Try again later.' });
  }
  const body = (request.body ?? {}) as { username?: unknown; password?: unknown };
  if (typeof body.username !== 'string' || typeof body.password !== 'string') {
    return reply.code(400).send({ error: 'Choose a username and password.' });
  }
  const result = await registerUsernameAccount(body.username, body.password);
  if (result.error) return reply.code(result.status ?? 400).send({ error: result.error });
  roomManager?.invalidateProfileCache();
  return { ok: true, username: result.username };
});

app.get('/api/me', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  return { profile: auth.profile };
});

app.get('/api/login-email', async (request, reply) => {
  const query = request.query as { username?: unknown };
  if (typeof query.username !== 'string' || !query.username.trim()) {
    return reply.code(400).send({ error: 'Choose a username.' });
  }
  const profile = await findProfileByUsername(query.username);
  if (!profile) return reply.code(404).send({ error: 'Player not found.' });
  return { email: syntheticEmailForUsername(profile.username) };
});

app.patch('/api/me', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  const raw = request.body;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return reply.code(400).send({ error: 'Invalid profile update.' });
  }
  const body = raw as Record<string, unknown>;
  for (const field of ['displayName', 'username', 'avatarSeed'] as const) {
    if (body[field] !== undefined && typeof body[field] !== 'string') {
      return reply.code(400).send({ error: 'Invalid profile update.' });
    }
  }
  const displayName = body.displayName as string | undefined;
  const usernameInput = body.username as string | undefined;
  const avatarSeed = body.avatarSeed as string | undefined;
  if (displayName !== undefined && (displayName.trim().length === 0 || displayName.trim().length > 28)) {
    return reply.code(400).send({ error: 'Use a display name with 1–28 characters.' });
  }
  if (avatarSeed !== undefined && avatarSeed.length > 64) {
    return reply.code(400).send({ error: 'Invalid avatar seed.' });
  }
  const currentUsername = auth.profile?.username;
  const nextUsername = usernameInput !== undefined && usernameInput.trim() ? normalizeUsername(usernameInput) : null;
  if (nextUsername && nextUsername !== currentUsername) {
    const problem = usernameProblem(nextUsername);
    if (problem) return reply.code(400).send({ error: problem });
  }
  if (nextUsername) {
    const available = await usernameAvailable(nextUsername, auth.accountId!);
    if (!available) return reply.code(409).send({ error: 'That username is already taken.' });
    if (nextUsername !== currentUsername) {
      const syncError = await syncLoginWithRetry(auth.accountId!, nextUsername);
      if (syncError) return reply.code(400).send({ error: syncError });
    }
  }
  const profile = await updateProfile(auth.accountId!, { displayName, username: nextUsername ?? undefined, avatarSeed });
  if (!profile) {
    if (nextUsername && currentUsername && nextUsername !== currentUsername) {
      const rollback = await syncLoginWithRetry(auth.accountId!, currentUsername);
      if (rollback) console.error('[profile] username rollback failed', auth.accountId, rollback);
    }
    return reply.code(400).send({ error: 'Could not update the profile.' });
  }
  roomManager?.invalidateProfileCache();
  return { profile };
});

async function syncLoginWithRetry(accountId: string, username: string): Promise<string | null> {
  let last: string | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    last = await syncLoginUsername(accountId, username);
    if (!last) return null;
    await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }
  console.error('[profile] login email sync failed', accountId, username, last);
  return last;
}

app.get('/api/leaderboard', async (request, reply) => {
  const address = trustedAddress(
    request.headers as Record<string, string | string[] | undefined>,
    request.raw.socket.remoteAddress ?? request.ip
  );
  if (!leaderboardAllowed(address)) {
    return reply.code(429).send({ error: 'Too many leaderboard requests. Try again in a minute.' });
  }
  const query = request.query as { period?: string };
  const auth = await authFromRequest(request);
  const period = query.period === '30d' ? '30d' : 'all';
  const entries = await cachedLeaderboard(period);
  let me: LeaderboardEntry | null = null;
  if (auth?.profile) {
    me = entries.find((entry) => entry.id === auth.profile!.id) ?? null;
    if (!me) {
      const rank = await leaderboardRank(period, auth.profile.rating);
      me = { ...auth.profile, rank };
    }
  }
  return { entries, me };
});

app.get('/api/players', async () => ({
  players: roomManager ? await roomManager.listPlayers() : []
}));

app.get('/api/history', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  return { games: await gameHistory(auth.accountId!) };
});

app.get('/api/achievements', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  return { achievements: await earnedAchievements(auth.accountId!) };
});

app.get('/api/profile/:username', async (request, reply) => {
  const params = request.params as { username: string };
  const found = await findProfileByUsername(params.username);
  if (!found) return reply.code(404).send({ error: 'Player not found.' });
  return { profile: found };
});

app.get('/api/rooms', async () => ({ rooms: roomManager?.listPublicRooms() ?? [] }));

if (existsSync(join(process.cwd(), 'dist/client'))) {
  await app.register(fastifyStatic, {
    root: join(process.cwd(), 'dist/client'),
    prefix: '/',
    wildcard: false
  });
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api') || request.url.startsWith('/socket.io')) {
      return reply.code(404).send({ error: 'Not found.' });
    }
    return reply.sendFile('index.html');
  });
}

let roomManager: RoomManager | null = null;

const io = new SocketServer<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(app.server, {
  cors: { origin: true, credentials: false },
  maxHttpBufferSize: 256 * 1024,
  pingTimeout: 25_000
});

io.use(async (socket, next) => {
  const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>;
  const token = typeof auth.token === 'string' ? auth.token : undefined;
  const guestKeyRaw = typeof auth.guestKey === 'string' ? auth.guestKey.trim() : '';
  const guestKey = /^[A-Za-z0-9_-]{8,64}$/.test(guestKeyRaw)
    ? guestKeyRaw
    : `guest_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
  const displayNameRaw = typeof auth.displayName === 'string' ? auth.displayName : '';
  let displayName = displayNameRaw.trim().replace(/\s+/g, ' ').slice(0, 28) || 'Guest';
  let accountId: string | undefined;
  let profile: Profile | undefined;
  if (token) {
    try {
      const user = await verifySupabaseToken(token);
      if (user) {
        const ensured = await ensureProfile(user.id, user.email, user.displayName);
        if (ensured) {
          profile = ensured;
          accountId = user.id;
          displayName = ensured.displayName;
        }
      }
    } catch (error) {
      console.error('[socket:auth]', error);
    }
  }
  socket.data.playerKey = accountId ?? guestKey;
  socket.data.guestKey = guestKey;
  socket.data.displayName = displayName;
  socket.data.accountId = accountId;
  socket.data.profile = profile;
  next();
});

roomManager = new RoomManager(io);

io.on('connection', (socket) => {
  safeNoAck('connection', () => {
    roomManager!.registerPresence(socket);
    socket.emit('room:list', roomManager!.listPublicRooms());
  });

  socket.on('lobby:list', (callback) => {
    safeAck('lobby:list', callback, [], () => roomManager!.listPublicRooms());
  });

  socket.on('room:create', (payload, callback) => {
    const parsed = roomCreateSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid room settings.' });
      return;
    }
    safeAck('room:create', callback, { ok: false, error: 'Could not create the room.' }, () =>
      roomManager!.createRoom(socket, parsed.data)
    );
  });

  socket.on('room:join', (payload, callback) => {
    const parsed = roomJoinSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid room code.' });
      return;
    }
    safeAck('room:join', callback, { ok: false, error: 'Could not join the room.' }, () =>
      roomManager!.joinRoom(socket, parsed.data.code, Boolean(parsed.data.spectator))
    );
  });

  socket.on('room:leave', () => {
    safeNoAck('room:leave', () => roomManager!.leaveRoom(socket));
  });

  socket.on('room:seat', (payload, callback) => {
    const parsed = roomSeatSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid seat.' });
      return;
    }
    safeAck('room:seat', callback, { ok: false, error: 'Could not take that seat.' }, () =>
      roomManager!.seatRoom(socket, parsed.data.seat)
    );
  });

  socket.on('room:configure', (payload, callback) => {
    const parsed = roomConfigureSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid seat configuration.' });
      return;
    }
    safeAck('room:configure', callback, { ok: false, error: 'Could not change that seat.' }, () =>
      roomManager!.configureSeat(socket, parsed.data.seat, parsed.data.kind, parsed.data.level)
    );
  });

  socket.on('room:start', (callback) => {
    safeAck('room:start', callback, { ok: false, error: 'Could not start the match.' }, () => {
      const room = roomManager!.roomForSocket(socket);
      return room
        ? roomManager!.startRoom(room, socket)
        : { ok: false, error: 'Not in a room.' };
    });
  });

  socket.on('room:rematch', (callback) => {
    safeAck('room:rematch', callback, { ok: false, error: 'Could not start the rematch.' }, () =>
      roomManager!.rematch(socket)
    );
  });

  socket.on('room:next', () => {
    safeNoAck('room:next', () => roomManager!.next(socket));
  });

  socket.on('auction:call', (payload, callback) => {
    const parsed = auctionCallSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid call.' });
      return;
    }
    safeAck('auction:call', callback, { ok: false, error: 'Could not make that call.' }, () =>
      roomManager!.call(socket, parsed.data.call)
    );
  });

  socket.on('play:card', (payload, callback) => {
    const parsed = playCardSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid card.' });
      return;
    }
    safeAck('play:card', callback, { ok: false, error: 'Could not play that card.' }, () =>
      roomManager!.playCard(socket, parsed.data.card)
    );
  });

  socket.on('play:undo', (callback) => {
    safeAck('play:undo', callback, { ok: false, error: 'Could not undo that card.' }, () =>
      roomManager!.undoPlay(socket)
    );
  });

  socket.on('play:undo:respond', (payload, callback) => {
    const parsed = playUndoRespondSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid takeback response.' });
      return;
    }
    safeAck('play:undo:respond', callback, { ok: false, error: 'Could not answer the takeback.' }, () =>
      roomManager!.respondToUndo(socket, parsed.data.accept)
    );
  });

  socket.on('play:claim', (payload, callback) => {
    const parsed = playClaimSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid number of tricks.' });
      return;
    }
    safeAck('play:claim', callback, { ok: false, error: 'Could not claim the tricks.' }, () =>
      roomManager!.claim(socket, parsed.data.tricks)
    );
  });

  socket.on('play:claim:respond', (payload, callback) => {
    const parsed = playClaimRespondSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid claim response.' });
      return;
    }
    safeAck('play:claim:respond', callback, { ok: false, error: 'Could not answer the claim.' }, () =>
      roomManager!.respondToClaim(socket, parsed.data.accept)
    );
  });

  socket.on('play:concede', (callback) => {
    safeAck('play:concede', callback, { ok: false, error: 'Could not concede the deal.' }, () =>
      roomManager!.concede(socket)
    );
  });

  socket.on('chat:send', (payload) => {
    const parsed = chatSendSchema.safeParse(payload);
    if (!parsed.success) {
      socket.emit('room:error', { code: 'bad_request', message: 'Invalid chat message.' });
      return;
    }
    safeNoAck('chat:send', () => roomManager!.chat(socket, parsed.data.text, Boolean(parsed.data.emote)));
  });

  socket.on('hint:request', (callback) => {
    try {
      replyAck(callback, roomManager!.hint(socket));
    } catch (error) {
      console.error('[socket:hint:request]', error);
      replyAck(callback, { suggestions: [] });
    }
  });

  socket.on('invite:send', (payload, callback) => {
    const parsed = inviteSendSchema.safeParse(payload);
    if (!parsed.success) {
      replyAck(callback, { ok: false, error: 'Invalid invitation.' });
      return;
    }
    safeAck('invite:send', callback, { ok: false, error: 'Could not send the invitation.' }, () =>
      roomManager!.sendInvite(socket, parsed.data.playerId, parsed.data.code)
    );
  });

  socket.on('profile:rename', (payload, callback) => {
    if (typeof payload?.displayName !== 'string') {
      replyAck(callback, { ok: false, error: 'Invalid display name.' });
      return;
    }
    safeAck('profile:rename', callback, { ok: false, error: 'Could not change the display name.' }, () =>
      roomManager!.rename(socket, payload.displayName)
    );
  });

  socket.on('presence:ping', () => {
    safeNoAck('presence:ping', () => roomManager!.touchPresence(socket));
  });

  socket.on('disconnect', () => {
    safeNoAck('disconnect', () => roomManager!.disconnect(socket));
  });
});

await app.listen({ port: config.port, host: config.host });
console.log(`Bridge listening on http://${config.host}:${config.port}`);
