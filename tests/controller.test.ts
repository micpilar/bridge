import { describe, expect, it } from 'vitest';
import { controllerForSeat } from '../src/shared/controller';
import type { SeatKind } from '../src/shared/protocol';
import type { Seat } from '../src/engine/types';

function seats(kinds: Record<Seat, SeatKind>): Record<Seat, { kind: SeatKind }> {
  return {
    N: { kind: kinds.N },
    E: { kind: kinds.E },
    S: { kind: kinds.S },
    W: { kind: kinds.W }
  };
}

describe('seat controllers', () => {
  it('lets a human dummy take over both declaring hands when the declarer is a bot', () => {
    const roomSeats = seats({ N: 'human', E: 'bot', S: 'bot', W: 'bot' });
    const play = { declarer: 'S' as Seat, dummy: 'N' as Seat };
    expect(controllerForSeat(roomSeats, play, 'S')).toBe('N');
    expect(controllerForSeat(roomSeats, play, 'N')).toBe('N');
  });

  it('leaves the defenders in control of their own cards in a takeover', () => {
    const roomSeats = seats({ N: 'human', E: 'bot', S: 'bot', W: 'bot' });
    const play = { declarer: 'S' as Seat, dummy: 'N' as Seat };
    expect(controllerForSeat(roomSeats, play, 'E')).toBe('E');
    expect(controllerForSeat(roomSeats, play, 'W')).toBe('W');
  });

  it('keeps the usual declarer-controls-dummy rule for human declarers', () => {
    const roomSeats = seats({ N: 'human', E: 'bot', S: 'bot', W: 'bot' });
    const play = { declarer: 'N' as Seat, dummy: 'S' as Seat };
    expect(controllerForSeat(roomSeats, play, 'S')).toBe('N');
    expect(controllerForSeat(roomSeats, play, 'N')).toBe('N');
  });
});
