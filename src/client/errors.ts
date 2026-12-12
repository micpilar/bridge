import type { Lang } from './i18n';

const PL: Record<string, string> = {
  'Accounts are not configured on this server.': 'Konta nie są skonfigurowane na tym serwerze.',
  'Accounts are not configured.': 'Konta nie są skonfigurowane.',
  'Use a password with at least 6 characters.': 'Hasło musi mieć co najmniej 6 znaków.',
  'Use a password with at most 72 characters.': 'Hasło może mieć najwyżej 72 znaki.',
  'That username is already taken.': 'Ta nazwa użytkownika jest już zajęta.',
  'That username is already taken. Try another one.': 'Ta nazwa użytkownika jest już zajęta. Wybierz inną.',
  'You cannot invite yourself.': 'Nie możesz zaprosić samego siebie.',
  'That player is not online.': 'Ten gracz nie jest online.',
  'That player is already at this table.': 'Ten gracz jest już przy tym stole.',
  'Sign in to invite players.': 'Zaloguj się, aby zapraszać graczy.',
  'At least one human seat is required.': 'Potrzebne jest co najmniej jedno miejsce dla gracza.',
  'Room not found.': 'Nie znaleziono stołu.',
  'Not in a room.': 'Nie jesteś przy stole.',
  'Not in this room.': 'Nie jesteś przy tym stole.',
  'The match has already started.': 'Mecz już się rozpoczął.',
  'That seat is not open for a human.': 'To miejsce nie jest przeznaczone dla gracza.',
  'That seat is taken.': 'To miejsce jest już zajęte.',
  'Only the host can change seats.': 'Tylko gospodarz może zmieniać miejsca.',
  'You cannot remove your own seat.': 'Nie możesz usunąć własnego miejsca.',
  'That seat is occupied by another player.': 'To miejsce zajmuje inny gracz.',
  'Only the host can start.': 'Tylko gospodarz może rozpocząć mecz.',
  'Only the host can start a rematch.': 'Tylko gospodarz może rozpocząć rewanż.',
  'Only players can advance.': 'Tylko gracze mogą przejść dalej.',
  'No active match.': 'Brak aktywnego meczu.',
  'Spectators cannot bid.': 'Widzowie nie mogą licytować.',
  'Spectators cannot play.': 'Widzowie nie mogą rozgrywać kart.',
  'Spectators cannot claim.': 'Widzowie nie mogą zgłaszać roszczenia.',
  'Spectators cannot concede.': 'Widzowie nie mogą poddać rozdania.',
  'Auction is closed.': 'Licytacja jest zamknięta.',
  'It is not your turn.': 'To nie Twoja kolej.',
  'Illegal call.': 'Niedozwolona odzywka.',
  'That card is not in the hand.': 'Tej karty nie ma w ręce.',
  'Play is not active.': 'Rozgrywka nie jest aktywna.',
  'You can claim only on your turn.': 'Roszczenie możesz zgłosić tylko w swojej kolejce.',
  'Invalid number of tricks.': 'Nieprawidłowa liczba lew.',
  'Spectators cannot answer a claim.': 'Widzowie nie mogą odpowiadać na roszczenie.',
  'There is no pending claim.': 'Brak oczekującego roszczenia.',
  'You cannot answer this claim.': 'Nie możesz odpowiedzieć na to roszczenie.',
  'You have already accepted this claim.': 'To roszczenie zostało już przez Ciebie przyjęte.',
  'Could not answer the claim.': 'Nie udało się odpowiedzieć na roszczenie.',
  'Wait for your turn.': 'Poczekaj na swoją kolejkę.',
  'The board is not finished.': 'Rozdanie nie zostało jeszcze rozliczone.',
  'Too many new accounts from this connection. Try again later.': 'Z tego połączenia utworzono zbyt wiele kont. Spróbuj ponownie później.',
  'Choose a username and password.': 'Wybierz nazwę użytkownika i hasło.',
  'Not signed in.': 'Nie jesteś zalogowany.',
  'Could not update the profile.': 'Nie udało się zaktualizować profilu.',
  'Player not found.': 'Nie znaleziono gracza.',
  'Not found.': 'Nie znaleziono.',
  'Could not create the account.': 'Nie udało się utworzyć konta.',
  'Could not load the leaderboard.': 'Nie udało się wczytać rankingu.',
  'Could not create the room.': 'Nie udało się utworzyć stołu.',
  'Could not join the room.': 'Nie udało się dołączyć do stołu.',
  'Could not take that seat.': 'Nie udało się zająć tego miejsca.',
  'Could not update the seat.': 'Nie udało się zaktualizować miejsca.',
  'Could not start.': 'Nie udało się rozpocząć meczu.',
  'Illegal card.': 'Niedozwolona karta.',
  'Could not claim.': 'Nie udało się zgłosić roszczenia.',
  'Could not concede.': 'Nie udało się poddać rozdania.',
  'No hint available.': 'Brak dostępnej podpowiedzi.',
  'Could not invite.': 'Nie udało się zaprosić.',
  'Enter a room code.': 'Wpisz kod stołu.',
  'Request failed.': 'Żądanie nie powiodło się.',
  'Failed to fetch': 'Brak połączenia z serwerem.',
  'NetworkError when attempting to fetch resource.': 'Brak połączenia z serwerem.',
  'Invalid login credentials': 'Nieprawidłowa nazwa użytkownika lub hasło.',
  'Email not confirmed': 'Konto nie zostało jeszcze potwierdzone.',
  'User already registered': 'Ta nazwa użytkownika jest już zajęta.',
  'Signups not allowed for this instance': 'Rejestracja jest wyłączona na tym serwerze.',
  'Password should be at least 6 characters.': 'Hasło musi mieć co najmniej 6 znaków.'
};

/**
 * Translates server and Supabase error messages for the Polish UI. Unknown
 * messages are returned unchanged so technical detail is never hidden.
 */
export function localizeError(message: string, lang: Lang = 'pl'): string {
  if (lang !== 'pl' || !message) return message;
  const exact = PL[message];
  if (exact) return exact;

  const openSeat = /^Seat ([NESW]) is still open\. Fill it or set a bot\.$/.exec(message);
  if (openSeat) return `Miejsce ${openSeat[1]} jest nadal wolne. Wypełnij je lub ustaw bota.`;
  const emptySeat = /^Seat ([NESW]) is empty\.$/.exec(message);
  if (emptySeat) return `Miejsce ${emptySeat[1]} jest puste.`;

  return message;
}
