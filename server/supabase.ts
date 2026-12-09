import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config, supabaseConfigured } from './config';
import type { Achievement, FriendEntry, GameHistoryEntry, LeaderboardEntry, Profile } from '../src/shared/protocol';
import type { ScoringMode, Side } from '../src/engine/types';
import { ACHIEVEMENTS } from '../src/shared/achievements';
import {
  isSyntheticEmail,
  normalizeUsername,
  syntheticEmailForUsername,
  usernameProblem
} from '../src/shared/account';

let admin: SupabaseClient | null = null;
let auth: SupabaseClient | null = null;

if (supabaseConfigured) {
  admin = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  auth = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

export { supabaseConfigured };

interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_seed: string;
  rating: number;
  games_rated: number;
  created_at?: string;
}

function rowToProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarSeed: row.avatar_seed,
    rating: row.rating,
    gamesRated: row.games_rated,
    createdAt: row.created_at
  };
}

function cleanUsername(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  return base || `player_${Math.random().toString(36).slice(2, 8)}`;
}

function cleanDisplayName(input: string): string {
  return input.trim().replace(/\s+/g, ' ').slice(0, 28) || 'Bridge Player';
}

export async function verifySupabaseToken(token: string): Promise<{ id: string; email?: string; displayName?: string } | null> {
  if (!auth) return null;
  try {
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user) return null;
    return {
      id: data.user.id,
      email: data.user.email,
      displayName:
        (data.user.user_metadata?.display_name as string | undefined) ??
        (data.user.user_metadata?.full_name as string | undefined) ??
        data.user.email?.split('@')[0]
    };
  } catch {
    return null;
  }
}

export async function ensureProfile(userId: string, email?: string, displayName?: string): Promise<Profile | null> {
  if (!admin) return null;
  const { data: existing } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (existing) return rowToProfile(existing as ProfileRow);

  const name = cleanDisplayName(displayName ?? email?.split('@')[0] ?? 'Bridge Player');
  let username = cleanUsername(name);
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data, error } = await admin
      .from('profiles')
      .insert({
        id: userId,
        username,
        display_name: name,
        avatar_seed: Math.random().toString(36).slice(2, 10),
        rating: 1000,
        games_rated: 0
      })
      .select('*')
      .single();
    if (!error && data) return rowToProfile(data as ProfileRow);
    if (error?.code === '23505') username = `${cleanUsername(name)}_${Math.floor(Math.random() * 900 + 100)}`;
    else break;
  }
  return null;
}

async function createProfileWithUsername(userId: string, username: string): Promise<Profile | null> {
  if (!admin) return null;
  const { data, error } = await admin
    .from('profiles')
    .insert({
      id: userId,
      username,
      display_name: username,
      avatar_seed: Math.random().toString(36).slice(2, 10),
      rating: 1000,
      games_rated: 0
    })
    .select('*')
    .single();
  if (error || !data) return null;
  return rowToProfile(data as ProfileRow);
}

export interface AccountRegistration {
  error?: string;
  status?: number;
  username?: string;
  email?: string;
  profile?: Profile;
}

/**
 * Creates a confirmed username account. Supabase still stores an email-shaped
 * identifier internally, but it is synthetic and never used for delivery.
 */
export async function registerUsernameAccount(input: string, password: string): Promise<AccountRegistration> {
  if (!admin) return { error: 'Accounts are not configured on this server.', status: 503 };
  const username = normalizeUsername(input);
  const problem = usernameProblem(username);
  if (problem) return { error: problem, status: 400 };
  if (typeof password !== 'string' || password.length < 6) {
    return { error: 'Use a password with at least 6 characters.', status: 400 };
  }
  if (password.length > 72) {
    return { error: 'Use a password with at most 72 characters.', status: 400 };
  }
  if (!(await usernameAvailable(username, ''))) {
    return { error: 'That username is already taken.', status: 409 };
  }

  const email = syntheticEmailForUsername(username);
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: username, username }
  });
  if (error || !data.user) {
    if (error && /already|exist|registered/i.test(error.message)) {
      return { error: 'That username is already taken.', status: 409 };
    }
    return { error: error?.message ?? 'Could not create the account.', status: 400 };
  }

  const profile = await createProfileWithUsername(data.user.id, username);
  if (!profile) {
    await admin.auth.admin.deleteUser(data.user.id).catch(() => {});
    return { error: 'That username is already taken. Try another one.', status: 409 };
  }
  return { username, email, profile };
}

/**
 * Keeps the hidden login identifier in step when a username account changes
 * its handle. Email accounts keep their original email and are left alone.
 */
export async function syncLoginUsername(userId: string, username: string): Promise<string | null> {
  if (!admin) return 'Accounts are not configured on this server.';
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) return 'Could not load the account.';
  if (!isSyntheticEmail(data.user.email)) return null;
  const nextEmail = syntheticEmailForUsername(username);
  if (data.user.email === nextEmail) return null;
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
    email: nextEmail,
    email_confirm: true
  });
  return updateError ? 'Could not update the login name.' : null;
}

export async function getProfile(userId: string): Promise<Profile | null> {
  if (!admin) return null;
  const { data } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle();
  return data ? rowToProfile(data as ProfileRow) : null;
}

export async function updateProfile(
  userId: string,
  patch: { displayName?: string; username?: string; avatarSeed?: string }
): Promise<Profile | null> {
  if (!admin) return null;
  const update: Record<string, unknown> = {};
  if (patch.displayName) update.display_name = cleanDisplayName(patch.displayName);
  if (patch.username) update.username = cleanUsername(patch.username);
  if (patch.avatarSeed) update.avatar_seed = patch.avatarSeed.slice(0, 24);
  if (Object.keys(update).length === 0) return getProfile(userId);
  const { data, error } = await admin.from('profiles').update(update).eq('id', userId).select('*').single();
  if (error || !data) return null;
  return rowToProfile(data as ProfileRow);
}

export async function leaderboard(scope: 'global' | 'friends', userId?: string, period: 'all' | '30d' = 'all'): Promise<LeaderboardEntry[]> {
  if (!admin) return [];
  let ids: string[] | null = null;
  if (scope === 'friends' && userId) {
    const friends = await friendList(userId);
    ids = [userId, ...friends.map((friend) => friend.id)];
  }
  let query = admin.from('profiles').select('*').order('rating', { ascending: false }).limit(100);
  if (ids) query = query.in('id', ids);
  if (period === '30d') {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    query = query.gte('updated_at', cutoff);
  }
  const { data } = await query;
  return (data ?? []).map((row, index) => {
    const profile = rowToProfile(row as ProfileRow);
    return {
      id: profile.id,
      username: profile.username,
      displayName: profile.displayName,
      rating: profile.rating,
      gamesRated: profile.gamesRated,
      rank: index + 1
    };
  });
}

export async function friendList(userId: string): Promise<FriendEntry[]> {
  if (!admin) return [];
  const { data } = await admin
    .from('friendships')
    .select('id, requester_id, addressee_id, status, created_at')
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
  if (!data || data.length === 0) return [];
  const otherIds = data.map((row) => (row.requester_id === userId ? row.addressee_id : row.requester_id));
  const { data: profiles } = await admin.from('profiles').select('*').in('id', otherIds);
  const byId = new Map((profiles ?? []).map((row) => [row.id, rowToProfile(row as ProfileRow)]));
  return data.map((row) => {
    const otherId = row.requester_id === userId ? row.addressee_id : row.requester_id;
    const profile = byId.get(otherId);
    return {
      id: otherId,
      username: profile?.username ?? 'unknown',
      displayName: profile?.displayName ?? 'Unknown',
      rating: profile?.rating ?? 1000,
      online: false,
      friendshipId: row.id,
      status: row.status as 'pending' | 'accepted',
      incoming: row.status === 'pending' && row.addressee_id === userId
    };
  });
}

export async function findProfileByUsername(username: string): Promise<Profile | null> {
  if (!admin) return null;
  const { data } = await admin.from('profiles').select('*').eq('username', cleanUsername(username)).maybeSingle();
  return data ? rowToProfile(data as ProfileRow) : null;
}

export async function sendFriendRequest(userId: string, targetId: string): Promise<{ ok: boolean; error?: string }> {
  if (!admin) return { ok: false, error: 'Accounts are not configured.' };
  if (userId === targetId) return { ok: false, error: 'You cannot add yourself.' };
  const { data: existing } = await admin
    .from('friendships')
    .select('id, status')
    .or(
      `and(requester_id.eq.${userId},addressee_id.eq.${targetId}),and(requester_id.eq.${targetId},addressee_id.eq.${userId})`
    )
    .maybeSingle();
  if (existing) {
    if (existing.status === 'accepted') return { ok: true };
    return { ok: false, error: 'A friend request already exists.' };
  }
  const { error } = await admin.from('friendships').insert({ requester_id: userId, addressee_id: targetId, status: 'pending' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function respondFriendRequest(userId: string, friendshipId: string, accept: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!admin) return { ok: false, error: 'Accounts are not configured.' };
  const { data } = await admin.from('friendships').select('*').eq('id', friendshipId).maybeSingle();
  if (!data) return { ok: false, error: 'Request not found.' };
  if (data.addressee_id !== userId) return { ok: false, error: 'Not your request.' };
  if (!accept) {
    await admin.from('friendships').delete().eq('id', friendshipId);
    return { ok: true };
  }
  const { error } = await admin.from('friendships').update({ status: 'accepted' }).eq('id', friendshipId);
  if (!error) {
    await awardAchievements(data.addressee_id as string, ['social']);
    await awardAchievements(data.requester_id as string, ['social']);
  }
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function applyEloUpdates(
  updates: Array<{ id: string; delta: number; rated: boolean }>
): Promise<void> {
  if (!admin) return;
  for (const update of updates) {
    const profile = await getProfile(update.id);
    if (!profile) continue;
    const rating = Math.max(100, profile.rating + update.delta);
    await admin
      .from('profiles')
      .update({
        rating,
        games_rated: profile.gamesRated + (update.rated ? 1 : 0),
        updated_at: new Date().toISOString()
      })
      .eq('id', update.id);
  }
}

export async function recordGameHistory(
  gameId: string,
  mode: ScoringMode,
  scores: Record<Side, number>,
  winner: Side | 'tie' | null,
  playerIds: string[],
  ratingDeltas: Record<string, number>
): Promise<void> {
  if (!admin) return;
  await admin.from('games').insert({
    id: gameId,
    mode,
    scores,
    winner,
    player_ids: playerIds,
    rating_deltas: ratingDeltas,
    played_at: new Date().toISOString()
  });
}

export async function gameHistory(userId: string): Promise<GameHistoryEntry[]> {
  if (!admin) return [];
  const { data } = await admin
    .from('games')
    .select('*')
    .contains('player_ids', [userId])
    .order('played_at', { ascending: false })
    .limit(30);
  if (!data) return [];
  const otherIds = [...new Set(data.flatMap((row) => (row.player_ids as string[]).filter((id) => id !== userId)))];
  const { data: profiles } = await admin.from('profiles').select('*').in('id', otherIds);
  const byId = new Map((profiles ?? []).map((row) => [row.id, rowToProfile(row as ProfileRow)]));
  return data.map((row) => ({
    id: row.id,
    mode: row.mode as ScoringMode,
    scores: row.scores as Record<Side, number>,
    winner: row.winner as Side | 'tie' | null,
    playedAt: row.played_at as string,
    opponents: (row.player_ids as string[]).filter((id) => id !== userId).map((id) => byId.get(id)?.displayName ?? 'Player'),
    ratingDelta: (row.rating_deltas as Record<string, number> | null)?.[userId]
  }));
}

export async function earnedAchievements(userId: string): Promise<Achievement[]> {
  if (!admin) return ACHIEVEMENTS.map((a) => ({ ...a }));
  const { data } = await admin.from('user_achievements').select('*').eq('user_id', userId);
  const map = new Map((data ?? []).map((row) => [row.code as string, row.earned_at as string]));
  return ACHIEVEMENTS.map((achievement) => ({ ...achievement, earnedAt: map.get(achievement.code) }));
}

export async function awardAchievements(userId: string, codes: string[]): Promise<string[]> {
  if (!admin) return [];
  const newly: string[] = [];
  const { data } = await admin.from('user_achievements').select('code').eq('user_id', userId);
  const owned = new Set((data ?? []).map((row) => row.code as string));
  for (const code of codes) {
    if (owned.has(code)) continue;
    const { error } = await admin.from('user_achievements').insert({ user_id: userId, code });
    if (!error) newly.push(code);
  }
  return newly;
}

export async function usernameAvailable(username: string, userId: string): Promise<boolean> {
  if (!admin) return false;
  const { data } = await admin.from('profiles').select('id').eq('username', cleanUsername(username)).maybeSingle();
  return !data || data.id === userId;
}
