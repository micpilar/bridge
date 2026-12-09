import type { PlayState, Seat } from '../engine/types';
import type { SeatKind } from './protocol';

/**
 * The seat that chooses the card for `seat`.
 *
 * Normally the declarer plays dummy's cards. When a human is dummy opposite
 * a bot declarer, that human takes over the whole declaring side so a solo
 * game never leaves them waiting for a bot to play both hands.
 */
export function controllerForSeat(
  seats: Record<Seat, { kind: SeatKind }>,
  play: Pick<PlayState, 'declarer' | 'dummy'>,
  seat: Seat
): Seat {
  const declarerIsBot = seats[play.declarer].kind === 'bot';
  const dummyIsHuman = seats[play.dummy].kind === 'human';
  if (declarerIsBot && dummyIsHuman && (seat === play.declarer || seat === play.dummy)) {
    return play.dummy;
  }
  return seat === play.dummy ? play.declarer : seat;
}
