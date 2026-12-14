import { describe, expect, it } from 'vitest';
import {
  auctionCallSchema,
  cardSchema,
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
} from '../server/validation';

const validCreate = {
  name: 'Test table',
  visibility: 'public',
  scoringMode: 'chicago',
  botLevel: 'club',
  seats: { N: 'human', E: 'bot', S: 'bot', W: 'bot' }
};

describe('socket payload validation', () => {
  it('accepts well-formed room payloads', () => {
    expect(roomCreateSchema.safeParse(validCreate).success).toBe(true);
    expect(roomCreateSchema.safeParse({ ...validCreate, solo: true }).success).toBe(true);
    expect(roomJoinSchema.safeParse({ code: 'ABCDEF', spectator: true }).success).toBe(true);
    expect(roomSeatSchema.safeParse({ seat: 'E' }).success).toBe(true);
    expect(roomConfigureSchema.safeParse({ seat: 'S', kind: 'bot', level: 'expert' }).success).toBe(true);
  });

  it('rejects malformed room payloads instead of throwing', () => {
    expect(roomCreateSchema.safeParse({}).success).toBe(false);
    expect(roomCreateSchema.safeParse({ ...validCreate, seats: { N: 'human' } }).success).toBe(false);
    expect(roomCreateSchema.safeParse({ ...validCreate, seats: { ...validCreate.seats, E: 'alien' } }).success).toBe(false);
    expect(roomCreateSchema.safeParse({ ...validCreate, scoringMode: 'bogus' }).success).toBe(false);
    expect(roomCreateSchema.safeParse({ ...validCreate, solo: 'yes' }).success).toBe(false);
    expect(roomJoinSchema.safeParse({}).success).toBe(false);
    expect(roomJoinSchema.safeParse({ code: 42 }).success).toBe(false);
    expect(roomSeatSchema.safeParse({ seat: 'X' }).success).toBe(false);
    expect(roomConfigureSchema.safeParse({ seat: 'N', kind: 'bot', level: 'impossible' }).success).toBe(false);
  });

  it('accepts legal calls and cards but rejects out-of-range values', () => {
    expect(auctionCallSchema.safeParse({ call: { type: 'pass' } }).success).toBe(true);
    expect(auctionCallSchema.safeParse({ call: { type: 'double' } }).success).toBe(true);
    expect(auctionCallSchema.safeParse({ call: { type: 'bid', level: 7, strain: 'NT' } }).success).toBe(true);
    expect(auctionCallSchema.safeParse({}).success).toBe(false);
    expect(auctionCallSchema.safeParse({ call: { type: 'bid', level: 8, strain: 'S' } }).success).toBe(false);
    expect(auctionCallSchema.safeParse({ call: { type: 'bid', level: 1, strain: 'X' } }).success).toBe(false);

    expect(playCardSchema.safeParse({ card: { suit: 'S', rank: 14 } }).success).toBe(true);
    expect(playCardSchema.safeParse({ card: { suit: 'S', rank: 1 } }).success).toBe(false);
    expect(playCardSchema.safeParse({ card: { suit: 'S', rank: 15 } }).success).toBe(false);
    expect(playCardSchema.safeParse({ card: { suit: 'S', rank: 10.5 } }).success).toBe(false);
    expect(cardSchema.safeParse({ suit: 'X', rank: 10 }).success).toBe(false);
    expect(playCardSchema.safeParse({}).success).toBe(false);
  });

  it('bounds claim and chat payloads', () => {
    expect(playClaimSchema.safeParse({ tricks: 0 }).success).toBe(true);
    expect(playClaimSchema.safeParse({ tricks: 13 }).success).toBe(true);
    expect(playClaimSchema.safeParse({ tricks: -1 }).success).toBe(false);
    expect(playClaimSchema.safeParse({ tricks: 14 }).success).toBe(false);
    expect(playClaimRespondSchema.safeParse({ accept: true }).success).toBe(true);
    expect(playClaimRespondSchema.safeParse({ accept: 'yes' }).success).toBe(false);
    expect(playUndoRespondSchema.safeParse({ accept: false }).success).toBe(true);
    expect(playUndoRespondSchema.safeParse({ accept: 1 }).success).toBe(false);
    expect(chatSendSchema.safeParse({ text: 'hello', emote: true }).success).toBe(true);
    expect(chatSendSchema.safeParse({}).success).toBe(false);
    expect(chatSendSchema.safeParse({ text: 'x'.repeat(1001) }).success).toBe(false);
    expect(inviteSendSchema.safeParse({ playerId: 'player-1', code: 'ABCDEF' }).success).toBe(true);
    expect(inviteSendSchema.safeParse({ code: 'ABCDEF' }).success).toBe(false);
  });
});
