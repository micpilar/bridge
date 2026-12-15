import { beforeAll, describe, expect, it, vi } from 'vitest';

let countLabel: typeof import('../src/client/lib').countLabel;
let ratedGamesLabel: typeof import('../src/client/lib').ratedGamesLabel;
let vulnerabilityLabel: typeof import('../src/client/lib').vulnerabilityLabel;

beforeAll(async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key)
  });
  vi.stubGlobal('navigator', { language: 'en-US' });
  ({ countLabel, ratedGamesLabel, vulnerabilityLabel } = await import('../src/client/lib'));
});

describe('client labels', () => {
  it('uses English singular and plural count nouns', () => {
    expect(countLabel(1, 'en', 'trick', 'tricks', 'lewa', 'lewy', 'lew')).toBe('1 trick');
    expect(countLabel(2, 'en', 'trick', 'tricks', 'lewa', 'lewy', 'lew')).toBe('2 tricks');
    expect(countLabel(0, 'en', 'card', 'cards', 'karta', 'karty', 'kart')).toBe('0 cards');
  });

  it('uses Polish one/few/many forms including the teen exception', () => {
    expect(countLabel(1, 'pl', 'trick', 'tricks', 'lewa', 'lewy', 'lew')).toBe('1 lewa');
    expect(countLabel(2, 'pl', 'trick', 'tricks', 'lewa', 'lewy', 'lew')).toBe('2 lewy');
    expect(countLabel(5, 'pl', 'trick', 'tricks', 'lewa', 'lewy', 'lew')).toBe('5 lew');
    expect(countLabel(12, 'pl', 'trick', 'tricks', 'lewa', 'lewy', 'lew')).toBe('12 lew');
    expect(countLabel(22, 'pl', 'trick', 'tricks', 'lewa', 'lewy', 'lew')).toBe('22 lewy');
  });

  it('pluralises rated games in both languages', () => {
    expect(ratedGamesLabel(1, 'en')).toBe('1 rated game');
    expect(ratedGamesLabel(2, 'en')).toBe('2 rated games');
    expect(ratedGamesLabel(1, 'pl')).toBe('1 mecz rankingowy');
    expect(ratedGamesLabel(3, 'pl')).toBe('3 mecze rankingowe');
    expect(ratedGamesLabel(8, 'pl')).toBe('8 meczów rankingowych');
  });

  it('uses the feminine Polish label for both vulnerable sides', () => {
    expect(vulnerabilityLabel('both', 'pl')).toBe('Obie');
    expect(vulnerabilityLabel('both', 'en')).toBe('Both');
  });
});
