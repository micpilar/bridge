import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config, supabaseConfigured } from './config';
import type { Achievement, GameHistoryEntry, LeaderboardEntry, Profile } from '../src/shared/protocol';
import type { ScoringMode, Side } from '../src/engine/types';
import type { EloUpdate } from './elo';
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
  if (base.length >= 3) return base;
  return `${base || 'player'}_${Math.random().toString(36).slice(2, 6)}`.slice(0, 20);
}

function cleanDisplayName(input: string): string {
  return input.trim().replace(/\s+/g, ' ').slice(0, 28) || 'Bridge Player';
}

export async function verifySupabaseToken(token: string): Promise<{ id: string; email?: string; displayName?: string } | null> {
  if (!auth) return null;
  try {
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user) return null;
    const metadata = data.user.user_metadata ?? {};
    const rawName =
      typeof metadata.display_name === 'string'
        ? metadata.display_name
        : typeof metadata.full_name === 'string'
          ? metadata.full_name
          : typeof data.user.email === 'string'
            ? data.user.email.split('@')[0]
            : undefined;
    return {
      id: data.user.id,
      email: typeof data.user.email === 'string' ? data.user.email : undefined,
      displayName: rawName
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
    if (error?.code === '23505') {
      // A concurrent first login may have inserted this same id. Re-select
      // before assuming the conflict is about the username.
      const { data: raced } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (raced) return rowToProfile(raced as ProfileRow);
      username = `${cleanUsername(name).slice(0, 14)}_${Math.floor(Math.random() * 900 + 100)}`;
    } else break;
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
  if (patch.username) update.username = normalizeUsername(patch.username);
  if (patch.avatarSeed) update.avatar_seed = patch.avatarSeed.slice(0, 24);
  if (Object.keys(update).length === 0) return getProfile(userId);
  const { data, error } = await admin.from('profiles').update(update).eq('id', userId).select('*').single();
  if (error || !data) return null;
  return rowToProfile(data as ProfileRow);
}

export async function leaderboard(period: 'all' | '30d' = 'all'): Promise<LeaderboardEntry[]> {
  if (!admin) return [];
  let query = admin
    .from('profiles')
    .select('*')
    .gt('games_rated', 0)
    .order('rating', { ascending: false })
    .limit(100);
  if (period === '30d') {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: games } = await admin
      .from('games')
      .select('player_ids, played_at')
      .gte('played_at', cutoff)
      .order('played_at', { ascending: false })
      .limit(10_000);
    const ids = [...new Set((games ?? []).flatMap((row) => (row.player_ids as string[]) ?? []))];
    if (ids.length === 0) return [];
    query = admin
      .from('profiles')
      .select('*')
      .gt('games_rated', 0)
      .in('id', ids)
      .order('rating', { ascending: false })
      .limit(100);
  }
  const { data } = await query;
  let previousRating: number | null = null;
  let currentRank = 0;
  return (data ?? []).map((row, index) => {
    const profile = rowToProfile(row as ProfileRow);
    if (profile.rating !== previousRating) {
      currentRank = index + 1;
      previousRating = profile.rating;
    }
    return {
      id: profile.id,
      username: profile.username,
      displayName: profile.displayName,
      rating: profile.rating,
      gamesRated: profile.gamesRated,
      rank: currentRank
    };
  });
}

/** Rank of a player outside the top 100, using the same period filter. */
export async function leaderboardRank(period: 'all' | '30d', rating: number): Promise<number> {
  if (!admin) return 0;
  let ids: string[] | null = null;
  if (period === '30d') {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: games } = await admin
      .from('games')
      .select('player_ids')
      .gte('played_at', cutoff)
      .order('played_at', { ascending: false })
      .limit(10_000);
    ids = [...new Set((games ?? []).flatMap((row) => (row.player_ids as string[]) ?? []))];
    if (ids.length === 0) return 0;
  }
  let query = admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .gt('games_rated', 0)
    .gt('rating', rating);
  if (ids) query = query.in('id', ids);
  const { count } = await query;
  return (count ?? 0) + 1;
}

/** All registered players. Public by design: no friendship gate. */
export async function publicProfiles(): Promise<Profile[]> {
  if (!admin) return [];
  const rows: ProfileRow[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await admin
      .from('profiles')
      .select('*')
      .order('rating', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error || !data || data.length === 0) break;
    rows.push(...(data as ProfileRow[]));
    if (data.length < pageSize) break;
  }
  return rows.map(rowToProfile);
}

export async function findProfileByUsername(username: string): Promise<Profile | null> {
  if (!admin) return null;
  const { data } = await admin.from('profiles').select('*').eq('username', normalizeUsername(username)).maybeSingle();
  return data ? rowToProfile(data as ProfileRow) : null;
}

const eloQueues = new Map<string, Promise<void>>();
let ratedGameRpcMissing = false;
let ratedGameFallbackWarned = false;

function isMissingRatedGameRpc(error: { code?: string; message?: string }): boolean {
  return error.code === 'PGRST202' || /could not find the function|does not exist/i.test(error.message ?? '');
}

/**
 * Apply Elo without a transaction. `applied` is the per-match, in-process
 * marker: it is match-unique, so another rated game finishing concurrently
 * cannot make this match look already applied. Unapplied players are written
 * conditionally from the profile as it is now; a partial retry resumes.
 */
export async function applyEloUpdates(
  updates: EloUpdate[],
  applied: Set<string> = new Set(),
  detectAlreadyApplied = false
): Promise<void> {
  if (!admin) return;
  for (const update of updates) {
    const previous = eloQueues.get(update.id) ?? Promise.resolve();
    const task = previous.then(async () => {
      if (applied.has(update.id)) return;
      const profile = await getProfile(update.id);
      if (!profile) throw new Error(`Missing profile ${update.id}`);
      if (detectAlreadyApplied) {
        const plannedBefore = update.beforeRating ?? profile.rating;
        const plannedGames = update.beforeGamesRated ?? profile.gamesRated;
        const plannedAfter = Math.max(100, plannedBefore + update.delta);
        const plannedAfterGames = plannedGames + (update.rated ? 1 : 0);
        if (profile.rating === plannedAfter && profile.gamesRated === plannedAfterGames) {
          applied.add(update.id);
          return;
        }
      }
      const beforeRating = profile.rating;
      const beforeGames = profile.gamesRated;
      const afterRating = Math.max(100, beforeRating + update.delta);
      const afterGames = beforeGames + (update.rated ? 1 : 0);
      const { data, error } = await admin!
        .from('profiles')
        .update({
          rating: afterRating,
          games_rated: afterGames,
          updated_at: new Date().toISOString()
        })
        .eq('id', update.id)
        .eq('rating', beforeRating)
        .eq('games_rated', beforeGames)
        .select('id');
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) {
        const latest = await getProfile(update.id);
        if (latest && latest.rating === afterRating && latest.gamesRated === afterGames) {
          applied.add(update.id);
          return;
        }
        throw new Error(`Could not apply the rating update for ${update.id}`);
      }
      applied.add(update.id);
    });
    const queued = task.catch(() => {});
    eloQueues.set(update.id, queued);
    try {
      await task;
    } finally {
      if (eloQueues.get(update.id) === queued) eloQueues.delete(update.id);
    }
  }
}

/**
 * Record history and apply Elo in one transaction when the SQL helper exists.
 * Falls back to the retry-safe two-step path on deployments that have not run
 * the latest schema yet. The game id makes history idempotent.
 */
export async function applyRatedGame(input: {
  gameId: string;
  mode: ScoringMode;
  scores: Record<Side, number>;
  winner: Side | 'tie' | null;
  playerIds: string[];
  deltas: Record<string, number>;
  updates: EloUpdate[];
  /** Per-match applied-player marker, shared with finalization retries. */
  applied?: Set<string>;
}): Promise<boolean> {
  if (!admin) return false;
  let detectAlreadyApplied = false;
  if (!ratedGameRpcMissing) {
    const { error } = await admin.rpc('apply_rated_game', {
      p_game_id: input.gameId,
      p_mode: input.mode,
      p_scores: input.scores,
      p_winner: input.winner,
      p_player_ids: input.playerIds,
      p_deltas: input.deltas
    });
    if (!error) return true;
    if (isMissingRatedGameRpc(error)) {
      ratedGameRpcMissing = true;
      if (!ratedGameFallbackWarned) {
        ratedGameFallbackWarned = true;
        console.warn(
          '[ratings] apply_rated_game is not installed; using the retry-safe fallback. Run supabase/schema.sql.'
        );
      }
    } else {
      // A timeout may leave the RPC committed. Detection is only used on this
      // path; normal fallback retries use the match-unique applied marker.
      detectAlreadyApplied = true;
      console.error('[ratings] apply_rated_game failed; using fallback', error.message);
    }
  }
  await applyEloUpdates(input.updates, input.applied, detectAlreadyApplied);
  await recordGameHistory(input.gameId, input.mode, input.scores, input.winner, input.playerIds, input.deltas);
  return false;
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
  const { error } = await admin.from('games').upsert(
    {
      id: gameId,
      mode,
      scores,
      winner,
      player_ids: playerIds,
      rating_deltas: ratingDeltas,
      played_at: new Date().toISOString()
    },
    { onConflict: 'id' }
  );
  if (error) throw new Error(`Could not record the game history: ${error.message}`);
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
  const { data, error: selectError } = await admin
    .from('user_achievements')
    .select('code')
    .eq('user_id', userId);
  if (selectError) throw new Error(`Could not read achievements: ${selectError.message}`);
  const owned = new Set((data ?? []).map((row) => row.code as string));
  for (const code of codes) {
    if (owned.has(code)) continue;
    const { error } = await admin.from('user_achievements').insert({ user_id: userId, code });
    if (!error) {
      newly.push(code);
      owned.add(code);
      continue;
    }
    // Another finalizer may have inserted the same badge concurrently.
    if (error.code !== '23505') {
      throw new Error(`Could not award achievement ${code}: ${error.message}`);
    }
  }
  return newly;
}

export async function usernameAvailable(username: string, userId: string): Promise<boolean> {
  if (!admin) return false;
  const { data } = await admin.from('profiles').select('id').eq('username', normalizeUsername(username)).maybeSingle();
  return !data || data.id === userId;
}
