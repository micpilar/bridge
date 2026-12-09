/** Usernames are the public handle and the login name for new accounts. */
export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

/**
 * New username accounts do not use a real inbox. Supabase still needs an
 * email-shaped identifier, so it lives on a domain that never receives mail.
 */
export const SYNTHETIC_EMAIL_DOMAIN = 'players.micpilar-bridge.onrender.com';

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase();
}

export function usernameProblem(input: string): string | null {
  const username = normalizeUsername(input);
  if (!username) return 'Choose a username.';
  if (username.length < USERNAME_MIN) return `Use at least ${USERNAME_MIN} characters.`;
  if (username.length > USERNAME_MAX) return `Use at most ${USERNAME_MAX} characters.`;
  if (!USERNAME_PATTERN.test(username)) return 'Use lowercase letters, numbers, or underscores only.';
  return null;
}

export function syntheticEmailForUsername(username: string): string {
  return `u_${normalizeUsername(username)}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

export function isSyntheticEmail(email: string | null | undefined): boolean {
  return Boolean(email?.toLowerCase().endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`));
}

export function looksLikeEmail(input: string): boolean {
  return input.includes('@');
}
