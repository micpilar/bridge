import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Globe2, Info, Moon, RefreshCw, ShieldCheck, Smartphone, Sun, UserRound } from 'lucide-react';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { useTheme } from '../theme';
import { cn, botLevelLabel, scoringLabel } from '../lib';

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { lang, setLang, t } = useLang();
  const displayName = useApp((state) => state.displayName);
  const setDisplayName = useApp((state) => state.setDisplayName);
  const profile = useApp((state) => state.profile);
  const connection = useApp((state) => state.connection);
  const connect = useApp((state) => state.connect);
  const config = useApp((state) => state.config);
  const setAuthDialog = useApp((state) => state.setAuthDialog);
  const notify = useApp((state) => state.notify);
  const [name, setName] = useState(displayName);
  const defaults = (() => {
    try {
      return JSON.parse(localStorage.getItem('bridge.defaults') ?? '{}') as { scoring?: string; botLevel?: string };
    } catch {
      return {};
    }
  })();
  const [defaultScoring, setDefaultScoring] = useState(defaults.scoring === 'rubber' || defaults.scoring === 'single' ? defaults.scoring : 'chicago');
  const [defaultBot, setDefaultBot] = useState(defaults.botLevel === 'friendly' || defaults.botLevel === 'expert' ? defaults.botLevel : 'club');

  const saveDefaults = () => {
    localStorage.setItem('bridge.defaults', JSON.stringify({ scoring: defaultScoring, botLevel: defaultBot }));
    notify(t('Default table settings saved.', 'Domyślne ustawienia stołu zapisane.'), 'success');
  };

  return (
    <div className="pt-6 md:pt-10">
      <p className="section-label">{t('Preferences', 'Preferencje')}</p>
      <h1 className="display-lg mt-1">{t('Make the table yours.', 'Dostosuj stół do siebie.')}</h1>
      <p className="mt-2 max-w-2xl text-[0.86rem] muted">
        {t('Everything here is stored on this device unless you are signed in.', 'Wszystko tutaj jest zapisane na tym urządzeniu, chyba że jesteś zalogowany.')}
      </p>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className="panel p-4">
          <p className="section-label">{t('Appearance', 'Wygląd')}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" className={cn('rounded-xl border p-3 text-left transition', theme === 'light' ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--line)] bg-[var(--surface-3)]')} onClick={() => setTheme('light')}>
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#f3eee2] text-[#1b3b32]"><Sun size={17} /></span>
              <p className="mt-2 text-[0.8rem] font-extrabold">{t('Parchment', 'Pergamin')}</p>
              <p className="text-[0.66rem] faint">{t('Warm light mode', 'Ciepły tryb jasny')}</p>
            </button>
            <button type="button" className={cn('rounded-xl border p-3 text-left transition', theme === 'dark' ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--line)] bg-[var(--surface-3)]')} onClick={() => setTheme('dark')}>
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#071a16] text-[#7fe0c3]"><Moon size={17} /></span>
              <p className="mt-2 text-[0.8rem] font-extrabold">{t('Midnight', 'Północ')}</p>
              <p className="text-[0.66rem] faint">{t('Deep green dark mode', 'Ciemny leśny motyw')}</p>
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
            <div className="flex items-center gap-2">
              <Globe2 size={16} className="text-[var(--accent)]" />
              <div>
                <p className="text-[0.78rem] font-extrabold">{t('Language', 'Język')}</p>
                <p className="text-[0.64rem] faint">{t('Interface and coaching hints', 'Interfejs i podpowiedzi trenera')}</p>
              </div>
            </div>
            <div className="segmented">
              <button type="button" className={cn(lang === 'en' && 'active')} onClick={() => setLang('en')}>EN</button>
              <button type="button" className={cn(lang === 'pl' && 'active')} onClick={() => setLang('pl')}>PL</button>
            </div>
          </div>
        </section>

        <section className="panel p-4">
          <p className="section-label">{t('Your name', 'Twoja nazwa')}</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"><UserRound size={18} /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.82rem] font-extrabold">{profile?.displayName ?? displayName}</p>
              <p className="text-[0.64rem] faint">{profile ? `@${profile.username} · ${t('account', 'konto')}` : t('guest on this device', 'gość na tym urządzeniu')}</p>
            </div>
            {profile ? (
              <Link to="/profile" className="btn btn-secondary btn-sm">{t('Manage', 'Zarządzaj')}</Link>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setAuthDialog('signin')}>{t('Sign in', 'Zaloguj')}</button>
            )}
          </div>
          {!profile && (
            <div className="mt-3 flex gap-2">
              <input className="input" value={name} maxLength={28} onChange={(event) => setName(event.target.value)} aria-label={t('Display name', 'Nazwa wyświetlana')} />
              <button
                type="button"
                className="btn btn-secondary shrink-0"
                onClick={async () => {
                  const saved = await setDisplayName(name);
                  if (saved) notify(t('Display name saved.', 'Nazwa zapisana.'), 'success');
                }}
              >
                <Check size={15} /> {t('Save', 'Zapisz')}
              </button>
            </div>
          )}
          <p className="mt-2 text-[0.65rem] leading-relaxed faint">
            {profile
              ? t('Change your display name and username on the profile page.', 'Zmień nazwę wyświetlaną i nazwę użytkownika na stronie profilu.')
              : t('A guest name is remembered by this browser. It is not a login and cannot be recovered on another device.', 'Nazwa gościa jest pamiętana przez tę przeglądarkę. To nie jest login i nie da się jej odzyskać na innym urządzeniu.')}
          </p>
        </section>

        <section className="panel p-4">
          <p className="section-label">{t('New table defaults', 'Domyślne ustawienia nowego stołu')}</p>
          <div className="mt-2 space-y-3">
            <div className="field">
              <span className="field-label">{t('Scoring', 'Punktacja')}</span>
              <div className="segmented w-full">
                {(['chicago', 'rubber', 'single'] as const).map((mode) => (
                  <button key={mode} type="button" className={cn('flex-1', defaultScoring === mode && 'active')} onClick={() => setDefaultScoring(mode)}>
                    {scoringLabel(mode, lang)}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="field-label">{t('Bot strength', 'Poziom botów')}</span>
              <div className="segmented w-full">
                {(['friendly', 'club', 'expert'] as const).map((level) => (
                  <button key={level} type="button" className={cn('flex-1', defaultBot === level && 'active')} onClick={() => setDefaultBot(level)}>
                    {botLevelLabel(level, lang)}
                  </button>
                ))}
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm w-full" onClick={saveDefaults}>
              <Check size={14} /> {t('Save defaults', 'Zapisz ustawienia domyślne')}
            </button>
          </div>
        </section>

        <section className="panel p-4">
          <p className="section-label">{t('Connection', 'Połączenie')}</p>
          <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-3">
            <div className="flex items-center gap-2">
              <span className={cn('badge-dot', connection === 'online' && 'online')} />
              <div>
                <p className="text-[0.78rem] font-extrabold">
                  {connection === 'online' ? t('Connected', 'Połączono') : connection === 'connecting' ? t('Connecting…', 'Łączenie…') : t('Offline', 'Brak połączenia')}
                </p>
                <p className="text-[0.64rem] faint">{t('Live rooms use a WebSocket; reconnect keeps your seat.', 'Stoły na żywo korzystają z WebSocketu; ponowne połączenie zachowuje miejsce.')}</p>
              </div>
            </div>
            <button type="button" className="icon-btn" onClick={connect} aria-label={t('Reconnect', 'Połącz ponownie')}><RefreshCw size={16} /></button>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[0.66rem] faint">
            <ShieldCheck size={13} />
            {config?.accountsEnabled ? t('Accounts enabled on this server', 'Konta włączone na tym serwerze') : t('Guest-only server (no Supabase keys)', 'Serwer tylko dla gości (brak kluczy Supabase)')}
          </div>
        </section>
      </div>

      <section className="panel mt-4 p-4">
        <p className="section-label">{t('About Bridge', 'O Bridge')}</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <div className="space-y-2 text-[0.76rem] leading-relaxed muted">
            <p>
              {t(
                'Bridge is a mobile-first contract bridge table built around the WJ Mini system. The bidding engine implements the supplied mini chart; sequences the chart does not define are handled conservatively with the known descriptive calls and pass, not with an invented convention.',
                'Bridge to stół brydżowy tworzony z myślą o telefonach, oparty na systemie WJ Mini. Silnik licytacji w pełni realizuje dostarczoną mini-tabelę i wraca do naturalnej licytacji, gdy sekwencja konkurencyjna nie jest opisana.'
              )}
            </p>
            <p>
              {t('WJ Mini system and terminology: Sławomir Maciejewski. The source PDF is used locally and is not redistributed.', 'System i terminologia WJ Mini: Sławomir Maciejewski. Źródłowy PDF jest używany lokalnie i nie jest rozpowszechniany.')}
            </p>
            <p>
              {t('Built with OpenCode using DeepSeek V4.1 Flash Free.', 'Zbudowane w OpenCode przy użyciu modelu DeepSeek V4.1 Flash Free.')}
            </p>
          </div>
          <div className="space-y-1.5 text-[0.72rem]">
            {[
              [t('Version', 'Wersja'), config?.version ?? '0.1.0'],
              [t('Scoring modes', 'Tryby punktacji'), lang === 'pl' ? 'Chicago · Rober · Jedno rozdanie' : 'Chicago · Rubber · Single'],
              [t('Bots', 'Boty'), lang === 'pl' ? 'Towarzyski · Klubowy · Ekspert' : 'Friendly · Club · Expert'],
              [t('Interface', 'Interfejs'), 'English · Polski'],
              [t('Accounts', 'Konta'), config?.accountsEnabled ? t('Optional Supabase', 'Opcjonalne Supabase') : t('Not configured', 'Nie skonfigurowano')]
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-2 border-b border-[var(--line)] py-1 last:border-0">
                <span className="faint">{label}</span>
                <span className="font-bold">{value}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-3 text-[0.7rem]">
          <Link to="/tutorial" className="font-extrabold text-[var(--accent)]">{t('Tutorial', 'Samouczek')}</Link>
          <Link to="/rooms" className="font-extrabold text-[var(--accent)]">{t('Open tables', 'Otwarte stoły')}</Link>
          <span className="ml-auto inline-flex items-center gap-1 faint"><Smartphone size={12} /> {t('Installable PWA', 'Instalowalna PWA')}</span>
        </div>
      </section>

      <div className="mt-4 flex items-start gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-[0.73rem] muted">
        <Info size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" />
        <p>
          {t(
            'Guest data lives in localStorage: your name, seat key, theme, language, and table defaults. Clearing site data removes them. Account data is stored in the configured Supabase project.',
            'Dane gościa są w localStorage: nazwa, klucz miejsca, motyw, język i domyślne ustawienia stołu. Wyczyszczenie danych strony je usuwa. Dane konta są przechowywane w skonfigurowanym projekcie Supabase.'
          )}
        </p>
      </div>
    </div>
  );
}
