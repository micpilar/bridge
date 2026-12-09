import { describe, expect, it } from 'vitest';
import {
  SYNTHETIC_EMAIL_DOMAIN,
  isSyntheticEmail,
  looksLikeEmail,
  normalizeUsername,
  syntheticEmailForUsername,
  usernameProblem
} from '../src/shared/account';

describe('username accounts', () => {
  it('normalizes handles for login and storage', () => {
    expect(normalizeUsername('  Bridge_Player  ')).toBe('bridge_player');
    expect(usernameProblem('bridge_player')).toBeNull();
  });

  it('rejects short, long, or unsupported handles', () => {
    expect(usernameProblem('ab')).not.toBeNull();
    expect(usernameProblem('bridge player')).not.toBeNull();
    expect(usernameProblem('bridge-player')).not.toBeNull();
    expect(usernameProblem('a'.repeat(21))).not.toBeNull();
  });

  it('builds an internal email that is never used for delivery', () => {
    expect(syntheticEmailForUsername('Bridge_Player')).toBe(`u_bridge_player@${SYNTHETIC_EMAIL_DOMAIN}`);
    expect(isSyntheticEmail(`u_bridge_player@${SYNTHETIC_EMAIL_DOMAIN}`)).toBe(true);
    expect(isSyntheticEmail('player@gmail.com')).toBe(false);
  });

  it('distinguishes an email login from a username login', () => {
    expect(looksLikeEmail('player@gmail.com')).toBe(true);
    expect(looksLikeEmail('bridge_player')).toBe(false);
  });
});
