import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeHelp,
  BookOpen,
  CheckCircle2,
  CircleDollarSign,
  Eye,
  Hand,
  Lightbulb,
  MessageCircle,
  Shield,
  Spade,
  Target,
  Users
} from 'lucide-react';
import type { Card } from '../../engine/types';
import { useLang } from '../i18n';
import { useApp } from '../store';
import { PlayingCard } from '../components/PlayingCard';
import { cn } from '../lib';

const trick: Array<{ seat: string; card: Card }> = [
  { seat: 'W', card: { suit: 'H', rank: 4 } },
  { seat: 'N', card: { suit: 'H', rank: 13 } },
  { seat: 'E', card: { suit: 'H', rank: 7 } },
  { seat: 'S', card: { suit: 'H', rank: 2 } }
];

function Section({
  id,
  kicker,
  title,
  icon: Icon,
  children
}: {
  id: string;
  kicker?: string;
  title: string;
  icon: typeof BookOpen;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="tutorial-section panel scroll-mt-24 p-5 md:p-6">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <Icon size={17} />
        </span>
        <div>
          {kicker && <p className="section-label !mb-0.5">{kicker}</p>}
          <h2 className="!mb-0 text-[1.25rem] leading-tight">{title}</h2>
        </div>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function TutorialPage() {
  const { t } = useLang();
  const profile = useApp((state) => state.profile);
  const setAuthDialog = useApp((state) => state.setAuthDialog);

  const sections = [
    { id: 'basics', label: t('The table in 60 seconds', 'Stół w 60 sekund') },
    { id: 'bidding', label: t('Bidding without fear', 'Licytacja bez strachu') },
    { id: 'wj', label: t('The WJ Mini chart', 'Tabela WJ Mini') },
    { id: 'play', label: t('What to do during play', 'Co robić w rozgrywce') },
    { id: 'defence', label: t('Defending', 'Obrona') },
    { id: 'hints', label: t('Hints and explanations', 'Podpowiedzi i wyjaśnienia') },
    { id: 'scoring', label: t('Scoring', 'Punktacja') },
    { id: 'multiplayer', label: t('Tables, players, spectators', 'Stoły, gracze, widzowie') }
  ];

  return (
    <div className="pt-6 md:pt-10">
      <div className="hero-panel p-5 md:p-8">
        <span className="eyebrow"><BookOpen size={12} /> {t('The friendly tutorial', 'Przyjazny samouczek')}</span>
        <h1 className="display-lg mt-3">{t('Bridge is simpler once someone tells you what to look at.', 'Brydż jest prostszy, gdy ktoś powie Ci, na co patrzeć.')}</h1>
        <p className="mt-3 max-w-3xl text-[0.9rem] leading-relaxed muted">
          {t(
            'This guide teaches the table, the auction, and — most importantly — what to actually do when the cards are on the table. WJ Mini is a complete Polish club system; the engine implements the full mini chart declared in the source PDF, and falls back to natural bidding with an explanation when a sequence is not covered.',
            'Ten przewodnik uczy stołu, licytacji i — co najważniejsze — co naprawdę robić, gdy karty leżą na stole. WJ Mini to kompletny polski system treflowy; silnik realizuje pełną mini-tabelę z PDF-a, a gdy sekwencja nie jest opisana, wraca do naturalnej licytacji i wyjaśnia, dlaczego.'
          )}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/" className="btn btn-primary"><Spade size={16} /> {t('Try a solo table', 'Wypróbuj stół z botami')}</Link>
          <a href="#play" className="btn btn-secondary">{t('Jump to play', 'Przejdź do rozgrywki')} <ArrowRight size={15} /></a>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_15rem]">
        <div className="space-y-4">
          <Section id="basics" kicker={t('Start here', 'Zacznij tutaj')} title={t('The table in 60 seconds', 'Stół w 60 sekund')} icon={Users}>
            <p className="text-[0.88rem] leading-relaxed muted">
              {t(
                'Four players sit around the table in fixed partnerships: North–South and East–West. Each of you gets 13 cards. A deal is played as a sequence of 13 tricks; the highest card in the led suit wins, unless someone plays a trump.',
                'Czterech graczy siedzi przy stole w stałych partnerstwach: NS i WE. Każdy dostaje 13 kart. Rozdanie to sekwencja 13 lew; wygrywa najwyższa karta w kolorze wyjścia, chyba że ktoś przebije atutem.'
              )}
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { title: t('Declarer', 'Rozgrywający'), body: t('The player who first bid the final strain for their side. They play both their own hand and dummy’s.', 'Gracz, który pierwszy zgłosił końcowe miano swojej strony. Gra zarówno swoją ręką, jak i ręką dziadka.') },
                { title: t('Dummy', 'Dziadek'), body: t('Declarer’s partner. Their hand goes face-up after the opening lead; declarer chooses the cards.', 'Partner rozgrywającego. Jego karty odkrywa się po pierwszym wyjściu; rozgrywający wybiera karty.') },
                { title: t('Defenders', 'Obrońcy'), body: t('The other partnership. They try to take enough tricks to defeat the contract.', 'Drugie partnerstwo. Próbują wziąć wystarczająco lew, by obłożyć kontrakt.') }
              ].map((item) => (
                <div key={item.title} className="stat-tile">
                  <p className="text-[0.78rem] font-extrabold">{item.title}</p>
                  <p className="mt-1 text-[0.72rem] leading-relaxed muted">{item.body}</p>
                </div>
              ))}
            </div>
            <div className="wj-note">
              <strong className="text-[var(--ink)]">{t('The table usually draws you at the bottom.', 'Stół zwykle rysuje Cię na dole.')}</strong>{' '}
              {t('Partner sits at the top and opponents left and right. In a human-dummy takeover the table anchors on the declaring side, and spectators watch from the South seat.', 'Partner siedzi na górze, przeciwnicy po bokach. Przy przejęciu rozgrywki przez człowieka-wistującego stół jest zakotwiczony po stronie rozgrywającego, a widzowie obserwują z miejsca South.')}
            </div>
          </Section>

          <Section id="bidding" kicker={t('Before the play', 'Przed rozgrywką')} title={t('Bidding without fear', 'Licytacja bez strachu')} icon={Target}>
            <p className="text-[0.88rem] leading-relaxed muted">
              {t(
                'The auction decides the contract: a level (1–7) and a strain (♣ ♦ ♥ ♠ or NT). Each bid must be higher than the last. Three passes end the auction. The side that bid the final contract supplies the declarer; the first player on that side to name the strain becomes declarer.',
                'Licytacja ustala kontrakt: poziom (1–7) i miano (♣ ♦ ♥ ♠ lub BA). Każda odzywka musi być wyższa od poprzedniej. Trzy pasy kończą licytację. Strona, która zgłosiła końcowy kontrakt, wyznacza rozgrywającego; zostaje nim pierwszy gracz tej strony, który zgłosił to miano.'
              )}
            </p>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
              <p className="section-label mb-2">{t('Auction example', 'Przykład licytacji')}</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['N', '1♣', true],
                  ['E', t('Pass', 'Pas'), false],
                  ['S', '1♦', true],
                  ['W', t('Pass', 'Pas'), false],
                  ['N', t('1NT', '1BA'), false],
                  ['E', t('Pass', 'Pas'), false],
                  ['S', t('3NT', '3BA'), false],
                  ['W', t('Pass', 'Pas'), false],
                  ['N', t('Pass', 'Pas'), false],
                  ['E', t('Pass', 'Pas'), false]
                ].map(([seat, call, alert], index) => (
                  <span key={index} className={cn('call-pill !bg-[var(--surface-solid)] !text-[var(--ink)] !border-[var(--line)]', index === 6 && 'pulse-gold')}>
                    <span className="seat-tag">{seat}</span> {call}{alert ? ' !' : ''}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[0.72rem] leading-relaxed muted">
                {t(
                  '1♣ is the Polish strong club; 1♦ is the negative reply. 1NT shows 15–17 balanced, and South’s 3NT is the natural game raise. Tap any call in the auction table to see why it was made.',
                  '1♣ to polski silny trefl; 1♦ to odpowiedź negatywna. 1BA pokazuje 15–17 PC w zrównoważonej ręce, a 3BA gracza S to naturalne podniesienie do końcówki. Dotknij dowolnej odzywki w tabeli licytacji, aby zobaczyć jej uzasadnienie.'
                )}
              </p>
            </div>
            <ul className="list-disc pl-5 text-[0.85rem] leading-relaxed muted">
              <li>{t('Pass, double (X), and redouble (XX) are always available when legal. A double multiplies penalties; redouble multiplies them again.', 'Pas, kontra (X) i rekontra (XX) są dostępne, gdy są dozwolone. Kontra zwiększa wartość zapisu; rekontra zwiększa ją ponownie.')}</li>
              <li>{t('An exclamation mark marks a conventional call. The explanation is stored with the bid, in both languages.', 'Wykrzyknik oznacza odzywkę konwencyjną. Wyjaśnienie jest zapisane przy odzywce, w obu językach.')}</li>
              <li>{t('Do not worry about memorising everything: press Hint on your turn and the coach proposes a call with a reason.', 'Nie musisz uczyć się wszystkiego na pamięć: naciśnij Podpowiedź w swojej kolejce, a trener zaproponuje odzywkę wraz z uzasadnieniem.')}</li>
            </ul>
          </Section>

          <Section id="wj" kicker={t('System reference', 'Dokumentacja systemu')} title={t('The WJ Mini chart', 'Tabela WJ Mini')} icon={BookOpen}>
            <p className="text-[0.88rem] leading-relaxed muted">
              {t(
                'The engine implements the WJ Mini chart from the supplied PDF. The summary below is the practical version; the game’s hint engine contains the full branching logic. If a sequence is not defined, the coach offers the descriptive calls it knows and always allows pass rather than inventing a convention.',
                'Silnik realizuje tabelę WJ Mini z dostarczonego PDF-a. Poniższe podsumowanie to wersja praktyczna; silnik podpowiedzi zawiera pełną logikę rozgałęzień. Jeśli sekwencja nie jest zdefiniowana, trener proponuje znane mu odzywki opisowe i zawsze dopuszcza pas, zamiast wymyślać konwencję.'
              )}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { title: t('1♣ — 18–22, any shape', '1♣ — 18–22, dowolny układ'), body: t('Polish club. Responses: 1♦ negative (0–7); 1♥/1♠/2♣/2♦ natural positives, 5+ cards; 1NT 8–11; 2NT 12–14; 3NT 15–17.', 'Polski trefl. Odpowiedzi: 1♦ negat (0–7); 1♥/1♠/2♣/2♦ naturalne pozytywne, 5+ kart; 1BA 8–11; 2BA 12–14; 3BA 15–17.') },
                { title: t('1♦ — 12–17, 5+ diamonds', '1♦ — 12–17, 5+ kar'), body: t('May be a four-card suit only in the Polish club style when no other opening fits; the normal chart requires five.', 'Może być czterokartowy tylko w stylu polskim, gdy nic innego nie pasuje; normalna tabela wymaga pięciu.') },
                { title: t('1♥ / 1♠ — 12–17, 5+ major', '1♥ / 1♠ — 12–17, 5+ starszy'), body: t('Five-card majors. Raise with fit and 6–9; 2NT is usually invitational or better with fit; splinters and Odwrotka continuations follow the chart.', 'Starsze pięciokartowe. Podniesienie z fitem za 6–9 PC; 2BA to zwykle inwit lub lepsza karta z fitem; splintery i dalsze odzywki po Odwrotce zgodnie z tabelą.') },
                { title: t('1NT — 15–17 balanced', '1BA — 15–17 zrównoważone'), body: t('Stayman 2♣, transfers 2♦/2♥/2♠/3♣, Gerber 4♣, 4NT natural/invitational. After a double, system is off and bids are natural.', 'Stayman 2♣, teksasy 2♦/2♥/2♠/3♣, Gerber 4♣, 4BA naturalne/inwitujące. Po kontrze system wyłączony, odzywki naturalne.') },
                { title: t('2♣ — 23+ or Acol', '2♣ — 23+ lub Acol'), body: t('Strong artificial 2♣. 2♦ waiting; subsequent bids natural, 2NT balanced 23–24.', 'Silne sztuczne 2♣. 2♦ negat (oczekujące); kolejne odzywki naturalne, 2BA zrównoważone 23–24.') },
                { title: t('2♦/2♥/2♠ — weak two', '2♦/2♥/2♠ — słabe dwa'), body: t('6-card suit, 6–10 points. 2NT asks for shortness. Raise pre-emptively; new suits are natural and constructive.', 'Sześciokart, 6–10 PC. 2BA pyta o krótkość. Podnieś zaporowo; nowe kolory naturalne i konstruktywne.') },
                { title: t('2NT — 23–24 balanced', '2BA — 23–24 zrównoważone'), body: t('Transfers 3♦/3♥/3♠/4♣; 4♦ is Texas diamonds (the PDF’s 4♣ ambiguity is resolved to Gerber).', 'Teksasy 3♦/3♥/3♠/4♣; 4♦ to Teksas na kara (niejednoznaczność 4♣ z PDF rozwiązano na Gerbera).') },
                { title: t('3NT — Gambling', '3BA — hazard'), body: t('A solid seven-card minor, no outside ace or king. Partner passes with stoppers or bids 4♣ to ask for the suit.', 'Solidny siedmiokart młodszy, bez bocznego asa i króla. Partner pasuje z zatrzymaniami lub licytuje 4♣, pytając o kolor.') },
                { title: t('Doubles and overcalls', 'Kontry i wejścia'), body: t('Takeout double, Sputnik double, negative doubles, penalty doubles, 1NT overcall 15–17, jump overcalls weak, cue-bid stopper inquiry, Michaels where the chart allows.', 'Kontra wywoławcza, Sputnik, kontry negatywne, kontry karne, wejście 1BA 15–17, skoki zaporowe, pytanie o zatrzymanie cue bidem, Michaels tam, gdzie tabela pozwala.') },
                { title: t('Slam tools', 'Narzędzia szlemowe'), body: t('Gerber 4♣ over NT; Blackwood 4NT and Hoyt 5NT with 1430/031 responses and king asks. Suit agreement is inferred from the auction.', 'Gerber 4♣ po BA; Blackwood 4BA i Hoyt 5BA z odpowiedziami 1430/031 i pytaniami o króle. Uzgodnienie koloru wynika z licytacji.') }
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
                  <p className="text-[0.8rem] font-extrabold text-[var(--ink)]">{item.title}</p>
                  <p className="mt-1 text-[0.72rem] leading-relaxed muted">{item.body}</p>
                </div>
              ))}
            </div>
            <div className="wj-note">
              {t(
                'The 2NT chart lists 4♣ twice — once as Gerber and once as diamonds. The engine uses 4♣ as Gerber and 4♦ as Texas diamonds, and shows that note in the bidding hints.',
                'Tabela po 2BA wymienia 4♣ dwukrotnie — raz jako Gerber, raz jako kara. Silnik używa 4♣ jako Gerbera, a 4♦ jako Teksasu na kara, i pokazuje tę uwagę w podpowiedziach licytacji.'
              )}
            </div>
          </Section>

          <Section id="play" kicker={t('The part everyone asks about', 'To, o co pytają wszyscy')} title={t('What to do during play', 'Co robić w rozgrywce')} icon={Hand}>
            <p className="text-[0.88rem] leading-relaxed muted">
              {t(
                'The auction is over, the opening lead is on the table, and dummy’s hand is face-up. Now the goal is simple: take at least the number of tricks your contract promises. Here is the loop you repeat for every trick.',
                'Licytacja się skończyła, pierwsze wyjście leży na stole, a ręka dziadka jest odkryta. Cel jest prosty: wziąć co najmniej tyle lew, ile obiecuje kontrakt. Oto pętla, którą powtarzasz w każdej lewie.'
              )}
            </p>
            <ol className="list-decimal space-y-2 pl-5 text-[0.85rem] leading-relaxed muted">
              <li>
                <strong className="text-[var(--ink)]">{t('Look at the led suit.', 'Spójrz na kolor wyjścia.')}</strong>{' '}
                {t('The first card of the trick sets the suit. If you have that suit, you must follow it. The game dims illegal cards automatically.', 'Pierwsza karta lewy wyznacza kolor. Jeśli masz ten kolor, musisz go dołożyć. Gra automatycznie przygasza karty, których nie wolno zagrać.')}
              </li>
              <li>
                <strong className="text-[var(--ink)]">{t('Decide whether to win.', 'Zdecyduj, czy brać lewę.')}</strong>{' '}
                {t('The highest card of the led suit wins, unless a trump appears. A trump beats every card of another suit. When the trick completes it is gathered toward the winning seat.', 'Wygrywa najwyższa karta koloru wyjścia, chyba że pojawi się atut. Atut bije każdą kartę innego koloru. Po zakończeniu lewy karty są zbierane w stronę wygrywającego miejsca.')}
              </li>
              <li>
                <strong className="text-[var(--ink)]">{t('If you cannot follow suit, choose.', 'Jeśli nie możesz dołożyć do koloru, wybierz.')}</strong>{' '}
                {t('You may ruff with a trump or discard any card. Discarding is a signal: keep winners, throw losers.', 'Możesz przebić atutem albo zrzucić dowolną kartę. Zrzutka to sygnał: zachowuj lewy, wyrzucaj przegrywające.')}
              </li>
              <li>
                <strong className="text-[var(--ink)]">{t('The winner leads next.', 'Zwycięzca lewy wychodzi do następnej.')}</strong>{' '}
                {t('The trick stays visible for a moment, then the winner leads to the next one. Keep an eye on the trick counter and the contract target at the centre of the table.', 'Lewa pozostaje chwilę widoczna, potem zwycięzca wychodzi do kolejnej. Obserwuj licznik lew i cel kontraktu na środku stołu.')}
              </li>
            </ol>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
              <p className="section-label mb-2">{t('A trick in progress', 'Lewa w trakcie')}</p>
              <div className="flex items-end justify-center gap-2">
                {trick.map((entry) => (
                  <div key={entry.seat} className="flex flex-col items-center gap-1">
                    <PlayingCard card={entry.card} static style={{ '--card-w': '3.1rem' } as React.CSSProperties} />
                    <span className="text-[0.6rem] font-extrabold faint">{entry.seat}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-center text-[0.72rem] leading-relaxed muted">
                {t('West led a heart, North played the king, and East followed. If South follows, North wins — unless hearts are trumped later. The winner leads the next trick.', 'W wyszedł w kiery, N dołożył króla, E dołożył 7♥. Jeśli S dołoży, N bierze — chyba że później ktoś przebije kiery atutem. Zwycięzca wychodzi do następnej lewy.')}
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="stat-tile">
                <p className="text-[0.78rem] font-extrabold">{t('As declarer, first make a plan.', 'Jako rozgrywający najpierw ułóż plan.')}</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-[0.72rem] leading-relaxed muted">
                  <li>{t('Count your sure winners and your losers before playing a card.', 'Policz pewne lewy i przegrywające, zanim zagrasz kartę.')}</li>
                  <li>{t('In a suit contract, draw trumps early unless you need to ruff losers first.', 'W kontrakcie kolorowym ściągnij atuty wcześnie, chyba że najpierw musisz przebić przegrywające.')}</li>
                  <li>{t('Establish a long side suit, then cash it once trumps are gone.', 'Wyrabiaj długi kolor boczny, a potem go wykorzystaj po ściągnięciu atutów.')}</li>
                  <li>{t('Play dummy’s cards by tapping them. You control both hands.', 'Zagrywaj karty dziadka, dotykając ich. Kontrolujesz obie ręce.')}</li>
                </ul>
              </div>
              <div className="stat-tile">
                <p className="text-[0.78rem] font-extrabold">{t('As a defender, cooperate.', 'Jako obrońca współpracuj.')}</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-[0.72rem] leading-relaxed muted">
                  <li>{t('Second hand plays low; third hand plays high when partner leads.', 'Drugi gracz kładzie nisko; trzeci wysoko, gdy partner wyszedł.')}</li>
                  <li>{t('Lead through dummy’s strength and towards its weakness.', 'Wychodź przez siłę dziadka, a w stronę jego słabości.')}</li>
                  <li>{t('Do not overtake partner’s winning honour without a reason.', 'Nie przejmuj bez potrzeby wygrywającej figury partnera.')}</li>
                  <li>{t('Cash a sure winner before switching; watch the trick count.', 'Weź pewną lewę, zanim zmienisz kolor; obserwuj licznik lew.')}</li>
                </ul>
              </div>
            </div>
            <div className="wj-note">
              <strong className="text-[var(--ink)]">{t('When the choice is not obvious, ask the coach.', 'Gdy wybór nie jest oczywisty, zapytaj trenera.')}</strong>{' '}
              {t('Press Hint during play. The coach ranks legal cards and explains the reason in plain language — cash the boss, win cheaply, duck, ruff, or discard the least useful card. The hint never forces you to follow it.', 'Naciśnij Podpowiedź w rozgrywce. Trener szereguje dozwolone karty i wyjaśnia powód prostym językiem — weź pewną lewę, wygraj tanio, przepuść, przebij albo zrzuć najmniej przydatną kartę. Podpowiedź nigdy nie zmusza Cię do jej wykonania.')}
            </div>
            <p className="text-[0.85rem] leading-relaxed muted">
              {t(
                'Claim any number of tricks from zero to the tricks remaining when you believe the play is decided: open the menu, choose Claim, and select the number. Every other occupied seat must accept before the claim is scored; any rejection resumes play, and an unanswered claim is withdrawn after 45 seconds. Concede ends the deal early and awards the remaining tricks to the opponents. Both actions are recorded in the match history.',
                'Zgłoś dowolną liczbę lew od zera do pozostałych lew, gdy uważasz, że rozgrywka jest rozstrzygnięta: otwórz menu, wybierz Roszczenie i wskaż liczbę. Każde inne zajęte miejsce musi je zaakceptować, zanim roszczenie zostanie rozliczone; sprzeciw wznawia grę, a roszczenie bez odpowiedzi zostaje wycofane po 45 sekundach. Poddanie kończy rozdanie wcześniej i oddaje pozostałe lewy przeciwnikom. Obie akcje trafiają do historii meczu.'
              )}
            </p>
          </Section>

          <Section id="defence" kicker={t('The other side', 'Druga strona')} title={t('Defending and the opening lead', 'Obrona i pierwsze wyjście')} icon={Shield}>
            <p className="text-[0.88rem] leading-relaxed muted">
              {t(
                'The defender on declarer’s left makes the opening lead. The game will show whose turn it is. Choose a card that starts your side’s plan: a safe honour, partner’s suit, or a low card through strength.',
                'Obrońca po lewej stronie rozgrywającego wykonuje pierwsze wyjście. Gra pokaże, czyja jest kolej. Wybierz kartę, która zaczyna plan Twojej strony: bezpieczną figurę, kolor partnera albo niską kartę przez siłę.'
              )}
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { icon: BadgeHelp, title: t('Honour leads', 'Wyjścia spod figur'), body: t('Lead the top of a sequence, or a low card from length. Against NT, length is your friend.', 'Wychodź z góry sekwensu albo nisko z długości. Przeciw BA długość jest Twoim sprzymierzeńcem.') },
                { icon: Eye, title: t('Watch dummy', 'Obserwuj dziadka'), body: t('Dummy is visible to everyone. Lead through dummy’s tenaces, not into them.', 'Dziadek jest widoczny dla wszystkich. Wychodź przez jego widełki, a nie w nie.') },
                { icon: MessageCircle, title: t('Keep the count', 'Licz lewy'), body: t('Count tricks for the defence. If declarer needs two more, find the two cards that can stop them.', 'Licz lewy obrony. Jeśli rozgrywający potrzebuje dwóch lew, znajdź dwie karty, które go zatrzymają.') }
              ].map((item) => (
                <div key={item.title} className="stat-tile">
                  <item.icon size={16} className="text-[var(--accent)]" />
                  <p className="mt-1 text-[0.76rem] font-extrabold">{item.title}</p>
                  <p className="mt-1 text-[0.71rem] leading-relaxed muted">{item.body}</p>
                </div>
              ))}
            </div>
          </Section>

          <Section id="hints" kicker={t('Never stuck', 'Nigdy w kropce')} title={t('Hints and explanations', 'Podpowiedzi i wyjaśnienia')} icon={Lightbulb}>
            <div className="space-y-2">
              {[
                { title: t('Bid hints', 'Podpowiedzi licytacji'), body: t('Tap Hint on your turn. You get up to four suggested calls, ranked, with the WJ rule name and a plain-language explanation. Alerts mark conventions.', 'Naciśnij Podpowiedź w swojej kolejce. Dostajesz do czterech propozycji, uszeregowanych, z nazwą reguły WJ i wyjaśnieniem prostym językiem. Alerty oznaczają konwencje.') },
                { title: t('Card hints', 'Podpowiedzi rozgrywki'), body: t('During play the coach ranks legal cards and explains the choice: cash, duck, ruff, draw trumps, or discard. Suggested cards are outlined in gold, and the hint sheet ranks them best first.', 'W rozgrywce trener szereguje dozwolone karty i wyjaśnia wybór: weź, przepuść, przebij, ściągnij atuty albo zrzuć. Proponowane karty mają złotą obwódkę, a panel podpowiedzi porządkuje je od najlepszej.') },
                { title: t('Bid explanations', 'Wyjaśnienia odzywek'), body: t('Every alert stores its meaning. Tap an alerted bid in the auction history to reopen the explanation in English or Polish.', 'Każdy alert przechowuje znaczenie. Dotknij alertowanej odzywki w historii licytacji, aby ponownie otworzyć wyjaśnienie po polsku lub angielsku.') },
                { title: t('Off-chart sequences', 'Sekwencje poza tabelą'), body: t('If the WJ Mini chart does not define a competitive sequence, the coach offers the descriptive calls it knows and always includes pass. It does not invent a convention or label an undefined call as part of the system.', 'Jeśli tabela WJ Mini nie opisuje sekwencji konkurencyjnej, trener proponuje znane mu odzywki opisowe i zawsze dopuszcza pas. Nie wymyśla konwencji ani nie oznacza niezdefiniowanej odzywki jako części systemu.') }
              ].map((item) => (
                <div key={item.title} className="flex gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                  <div>
                    <p className="text-[0.79rem] font-extrabold">{item.title}</p>
                    <p className="mt-0.5 text-[0.73rem] leading-relaxed muted">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section id="scoring" kicker={t('Numbers', 'Liczby')} title={t('Scoring without a spreadsheet', 'Punktacja bez arkusza')} icon={CircleDollarSign}>
            <p className="text-[0.88rem] leading-relaxed muted">
              {t(
                'Bridge supports Chicago (four deals, rotating vulnerability), rubber bridge, and a single deal. Solo defaults to Chicago. The scoreboard shows contract points, bonuses, penalties, and the running match total, with a breakdown in both languages.',
                'Bridge obsługuje Chicago (cztery rozdania, zmienne założenia), rober i pojedyncze rozdanie. Gra z botami domyślnie wybiera Chicago. Tablica wyników pokazuje punkty za kontrakt, premie, kary i sumę meczu, z rozbiciem w obu językach.'
              )}
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[0.85rem] leading-relaxed muted">
              <li>{t('Making a contract: trick points plus a game bonus if the contract reaches game, and slam bonuses at 6 or 7.', 'Wygrany kontrakt: punkty za lewy plus premia za dograną, jeśli kontrakt osiąga końcówkę, oraz premie szlemowe przy 6 lub 7.')}</li>
              <li>{t('Undertricks: 50 per trick undoubled, 100 doubled, 200 redoubled; vulnerability increases doubled penalties.', 'Kary za obłożenie: 50 za lewę bez kontry, 100 z kontrą, 200 z rekontrą; założenia zwiększają kary z kontrą.')}</li>
              <li>{t('Chicago carries partscores between deals; an unfinished partscore is worth 100 at the end. A game wipes both sides’ partscore.', 'Chicago przenosi częściówki między rozdaniami; niedokończona częściówka jest warta 100 na końcu. Dograna kasuje częściówki obu stron.')}</li>
              <li>{t('Rated Elo matches require four signed-in humans and Chicago or rubber scoring. Bot games are always casual.', 'Rankingowe mecze Elo wymagają czterech zalogowanych graczy i punktacji Chicago lub rober. Gry z botami są zawsze towarzyskie.')}</li>
            </ul>
          </Section>

          <Section id="multiplayer" kicker={t('People', 'Ludzie')} title={t('Tables, players, spectators', 'Stoły, gracze, widzowie')} icon={Users}>
            <p className="text-[0.88rem] leading-relaxed muted">
              {t(
                'Open a public table to meet other players, or a private one and share its code. The host sets each seat to human, bot, or empty, and can change bot strength before the start. Seats you leave empty must be filled before the deal.',
                'Otwórz publiczny stół, by poznać innych graczy, albo prywatny i udostępnij jego kod. Gospodarz ustawia każde miejsce jako gracza, bota lub puste miejsce i może zmienić siłę botów przed startem. Puste miejsca trzeba wypełnić przed rozdaniem.'
              )}
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[0.85rem] leading-relaxed muted">
              <li>{t('Players: every account is public in the player directory. See who is online, where they are seated, and invite anyone straight into your room — no friend requests. Chat and quick emotes sit in the table drawer.', 'Gracze: każde konto jest publiczne w katalogu graczy. Sprawdź, kto jest online i przy jakim stole siedzi, i zaproś dowolną osobę bezpośrednio do swojego stołu — bez zaproszeń do znajomych. Czat i szybkie emotikony są w panelu stołu.')}</li>
              <li>{t('Spectators see all four hands only when the deal is over; during play they see the same dummy and trick information as the table.', 'Widzowie widzą wszystkie cztery ręce dopiero po zakończeniu rozdania; w trakcie gry widzą dziadka i lewy tak samo jak stół.')}</li>
              <li>{t('Reconnect freely: your seat is held by your guest key or account. If you leave a lobby seat it opens again; during a match a bot covers absent players after a short clock.', 'Łącz się ponownie bez obaw: Twoje miejsce jest trzymane przez klucz gościa lub konto. Jeśli opuścisz miejsce w poczekalni, znów się otworzy; w trakcie meczu bot przejmie nieobecnego gracza po krótkim czasie.')}</li>
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link to="/" className="btn btn-primary"><Spade size={16} /> {t('Start a solo match', 'Rozpocznij grę z botami')}</Link>
              <Link to="/players" className="btn btn-secondary"><Users size={16} /> {t('Meet the players', 'Poznaj graczy')}</Link>
              {!profile && (
                <button type="button" className="btn btn-ghost" onClick={() => setAuthDialog('signin')}>{t('Create an optional account', 'Załóż opcjonalne konto')}</button>
              )}
            </div>
          </Section>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-3">
            <div className="panel p-3">
              <p className="section-label mb-2 px-1">{t('On this page', 'Na tej stronie')}</p>
              <nav className="space-y-0.5">
                {sections.map((section) => (
                  <a key={section.id} href={`#${section.id}`} className="block rounded-lg px-2 py-1.5 text-[0.75rem] font-bold text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--ink)]">
                    {section.label}
                  </a>
                ))}
              </nav>
            </div>
            <div className="wj-note !text-[0.72rem]">
              <p className="font-extrabold text-[var(--ink)]">{t('Attribution', 'Atrybucja')}</p>
              <p className="mt-1">{t('WJ Mini by Sławomir Maciejewski. The system summary follows the supplied mini chart; the PDF itself is not redistributed.', 'WJ Mini autorstwa Sławomira Maciejewskiego. Podsumowanie systemu opiera się na dostarczonej mini-tabeli; sam PDF nie jest rozpowszechniany.')}</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
