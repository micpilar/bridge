import 'dotenv/config';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { Server as SocketServer } from 'socket.io';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config, supabaseConfigured } from './config';
import { RoomManager } from './rooms';
import {
  ensureProfile,
  friendList,
  gameHistory,
  getProfile,
  leaderboard,
  registerUsernameAccount,
  respondFriendRequest,
  sendFriendRequest,
  supabaseConfigured as accountsEnabled,
  syncLoginUsername,
  updateProfile,
  usernameAvailable,
  verifySupabaseToken,
  earnedAchievements
} from './supabase';
import { normalizeUsername, usernameProblem } from '../src/shared/account';
import type {
  ClientToServerEvents,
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

app.get('/api/health', async () => ({ ok: true, accounts: accountsEnabled, up: process.uptime() }));

app.get('/api/config', async () => ({
  supabaseUrl: config.supabaseUrl,
  supabaseAnonKey: config.supabaseAnonKey,
  accountsEnabled,
  version: '0.1.0'
}));

app.post('/api/register', async (request, reply) => {
  if (!accountsEnabled) return reply.code(503).send({ error: 'Accounts are not configured on this server.' });
  if (!registrationAllowed(request.ip || 'unknown')) {
    return reply.code(429).send({ error: 'Too many new accounts from this connection. Try again later.' });
  }
  const body = (request.body ?? {}) as { username?: unknown; password?: unknown };
  if (typeof body.username !== 'string' || typeof body.password !== 'string') {
    return reply.code(400).send({ error: 'Choose a username and password.' });
  }
  const result = await registerUsernameAccount(body.username, body.password);
  if (result.error) return reply.code(result.status ?? 400).send({ error: result.error });
  return { ok: true, username: result.username };
});

app.get('/api/me', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  return { profile: auth.profile };
});

app.patch('/api/me', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  const body = (request.body ?? {}) as { displayName?: string; username?: string; avatarSeed?: string };
  const currentUsername = auth.profile?.username;
  const nextUsername = body.username ? normalizeUsername(body.username) : null;
  if (nextUsername && nextUsername !== currentUsername) {
    const problem = usernameProblem(nextUsername);
    if (problem) return reply.code(400).send({ error: problem });
  }
  if (nextUsername) {
    const available = await usernameAvailable(nextUsername, auth.accountId!);
    if (!available) return reply.code(409).send({ error: 'That username is already taken.' });
    if (nextUsername !== currentUsername) {
      const syncError = await syncLoginUsername(auth.accountId!, nextUsername);
      if (syncError) return reply.code(400).send({ error: syncError });
    }
  }
  const profile = await updateProfile(auth.accountId!, { ...body, username: nextUsername ?? undefined });
  if (!profile) {
    if (nextUsername && currentUsername && nextUsername !== currentUsername) {
      await syncLoginUsername(auth.accountId!, currentUsername);
    }
    return reply.code(400).send({ error: 'Could not update the profile.' });
  }
  return { profile };
});

app.get('/api/leaderboard', async (request, reply) => {
  const query = request.query as { scope?: string; period?: string };
  const auth = await authFromRequest(request);
  const scope = query.scope === 'friends' ? 'friends' : 'global';
  const period = query.period === '30d' ? '30d' : 'all';
  if (scope === 'friends' && !auth) return reply.code(401).send({ error: 'Sign in to see friend rankings.' });
  const entries = await leaderboard(scope, auth?.accountId, period);
  return { entries, me: auth?.profile ?? null };
});

app.get('/api/friends', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  return { friends: await friendList(auth.accountId!) };
});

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
  const profiles = await leaderboard('global', undefined, 'all');
  const found = profiles.find((entry) => entry.username === params.username.toLowerCase());
  if (!found) return reply.code(404).send({ error: 'Player not found.' });
  return { profile: found };
});

app.post('/api/friends/request', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  const body = (request.body ?? {}) as { username?: string; friendId?: string };
  let targetId = body.friendId;
  if (!targetId && body.username) {
    const entries = await leaderboard('global', undefined, 'all');
    const found = entries.find((entry) => entry.username === body.username!.toLowerCase());
    targetId = found?.id;
  }
  if (!targetId) return reply.code(404).send({ error: 'Player not found.' });
  const result = await sendFriendRequest(auth.accountId!, targetId);
  if (!result.ok) return reply.code(400).send({ error: result.error });
  return { ok: true };
});

app.post('/api/friends/respond', async (request, reply) => {
  const auth = await authFromRequest(request);
  if (!auth) return reply.code(401).send({ error: 'Not signed in.' });
  const body = (request.body ?? {}) as { friendshipId?: string; accept?: boolean };
  if (!body.friendshipId) return reply.code(400).send({ error: 'Missing request id.' });
  const result = await respondFriendRequest(auth.accountId!, body.friendshipId, Boolean(body.accept));
  if (!result.ok) return reply.code(400).send({ error: result.error });
  return { ok: true };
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
  const auth = (socket.handshake.auth ?? {}) as { token?: string; guestKey?: string; displayName?: string };
  const guestKeyRaw = (auth.guestKey ?? '').trim();
  const guestKey = /^[A-Za-z0-9_-]{8,64}$/.test(guestKeyRaw)
    ? guestKeyRaw
    : `guest_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
  let displayName = (auth.displayName ?? '').trim().replace(/\s+/g, ' ').slice(0, 28) || 'Guest';
  let accountId: string | undefined;
  let profile: Profile | undefined;
  if (auth.token) {
    const user = await verifySupabaseToken(auth.token);
    if (user) {
      const ensured = await ensureProfile(user.id, user.email, user.displayName);
      if (ensured) {
        profile = ensured;
        accountId = user.id;
        displayName = ensured.displayName;
      }
    }
  }
  socket.data.playerKey = accountId ?? guestKey;
  socket.data.displayName = displayName;
  socket.data.accountId = accountId;
  socket.data.profile = profile;
  next();
});

roomManager = new RoomManager(io);

io.on('connection', (socket) => {
  roomManager!.registerPresence(socket);
  socket.emit('room:list', roomManager!.listPublicRooms());

  socket.on('lobby:list', (callback) => {
    callback(roomManager!.listPublicRooms());
  });

  socket.on('room:create', (payload, callback) => {
    const result = roomManager!.createRoom(socket, payload);
    if (result.ok) callback(result);
    else callback(result);
  });

  socket.on('room:join', (payload, callback) => {
    callback(roomManager!.joinRoom(socket, payload.code, Boolean(payload.spectator)));
  });

  socket.on('room:leave', () => {
    roomManager!.leaveRoom(socket);
  });

  socket.on('room:seat', (payload, callback) => {
    const result = roomManager!.seatRoom(socket, payload.seat);
    callback?.(result);
  });

  socket.on('room:configure', (payload, callback) => {
    const result = roomManager!.configureSeat(socket, payload.seat, payload.kind, payload.level);
    callback?.(result);
  });

  socket.on('room:start', (callback) => {
    const room = roomManager!.roomForSocket(socket);
    const result = room
      ? roomManager!.startRoom(room, socket)
      : { ok: false, error: 'Not in a room.' };
    callback?.(result);
  });

  socket.on('room:rematch', () => {
    roomManager!.rematch(socket);
  });

  socket.on('room:next', () => {
    roomManager!.next(socket);
  });

  socket.on('auction:call', (payload, callback) => {
    callback?.(roomManager!.call(socket, payload.call));
  });

  socket.on('play:card', (payload, callback) => {
    callback?.(roomManager!.playCard(socket, payload.card, Boolean(payload.asDummy)));
  });

  socket.on('play:undo', (callback) => {
    callback?.(roomManager!.undoPlay(socket));
  });

  socket.on('play:claim', (payload, callback) => {
    callback?.(roomManager!.claim(socket, payload.tricks));
  });

  socket.on('play:concede', () => {
    roomManager!.concede(socket);
  });

  socket.on('chat:send', (payload) => {
    roomManager!.chat(socket, payload.text, Boolean(payload.emote));
  });

  socket.on('hint:request', (callback) => {
    callback(roomManager!.hint(socket));
  });

  socket.on('invite:send', (payload, callback) => {
    callback?.(roomManager!.sendInvite(socket, payload.friendId, payload.code));
  });

  socket.on('presence:ping', () => {
    roomManager!.registerPresence(socket);
  });

  socket.on('disconnect', () => {
    roomManager!.disconnect(socket);
  });
});

await app.listen({ port: config.port, host: config.host });
console.log(`Bridge listening on http://${config.host}:${config.port}`);
