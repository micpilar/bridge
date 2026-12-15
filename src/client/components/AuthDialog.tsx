import { useEffect, useState } from 'react';
import { AtSign, Lock, Loader2 } from 'lucide-react';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Modal } from './Overlay';
import { registerAccount, signIn } from '../auth';
import { localizeError } from '../errors';
import { USERNAME_MAX, USERNAME_PATTERN, normalizeUsername } from '../../shared/account';

export function AuthDialog() {
  const mode = useApp((state) => state.authDialog);
  const setAuthDialog = useApp((state) => state.setAuthDialog);
  const config = useApp((state) => state.config);
  const notify = useApp((state) => state.notify);
  const { t, lang } = useLang();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode) {
      setError(null);
      setBusy(false);
    }
  }, [mode]);

  if (!mode) return null;
  const signup = mode === 'signup';
  const accounts = config?.accountsEnabled ?? false;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const value = identifier.trim();
      if (signup) {
        const username = normalizeUsername(value);
        if (username.length < 3) {
          setError(t('Use at least 3 characters for your username.', 'Użyj co najmniej 3 znaków w nazwie użytkownika.'));
          return;
        }
        if (!USERNAME_PATTERN.test(username)) {
          setError(t('Use lowercase letters, numbers, or underscores only.', 'Używaj tylko małych liter, cyfr i podkreślników.'));
          return;
        }
        const result = await registerAccount(username, password);
        if (result.error) {
          setError(localizeError(result.error, lang));
          return;
        }
        notify(t('Account created. Welcome to Bridge.', 'Konto utworzone. Witaj w Bridge.'), 'success');
        setAuthDialog(null);
      } else {
        if (!value) {
          setError(t('Enter your username or email.', 'Podaj nazwę użytkownika lub e-mail.'));
          return;
        }
        const result = await signIn(value, password);
        if (result.error) {
          setError(localizeError(result.error, lang));
          return;
        }
        notify(t('Signed in. Welcome back.', 'Zalogowano. Witaj ponownie.'), 'success');
        setAuthDialog(null);
      }
    } catch (error) {
      setError(localizeError(error instanceof Error ? error.message : 'Could not sign in.', lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => setAuthDialog(null)}
      title={signup ? t('Create an account', 'Załóż konto') : t('Welcome back', 'Witaj ponownie')}
      subtitle={
        accounts
          ? t(
              'Accounts are optional. Your username is your login; no email is needed.',
              'Konta są opcjonalne. Nazwa użytkownika służy do logowania; e-mail nie jest potrzebny.'
            )
          : t(
              'Accounts are not configured on this server. You can still play as a guest.',
              'Konta nie są skonfigurowane na tym serwerze. Nadal możesz grać jako gość.'
            )
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {!accounts && (
          <div className="wj-note">
            {t(
              'The server has no Supabase keys. Guest play, solo, and multiplayer all work; ratings and the public player directory are disabled.',
              'Serwer nie ma kluczy Supabase. Gra gościa, gra z botami i gra wieloosobowa działają; ranking i publiczny katalog graczy są wyłączone.'
            )}
          </div>
        )}
        <label className="field">
          <span className="field-label">{signup ? t('Username', 'Nazwa użytkownika') : t('Username or email', 'Nazwa użytkownika lub e-mail')}</span>
          <div className="relative">
            <AtSign size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
            <input
              className="input has-icon"
              required
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder={signup ? 'bridge_player' : t('username or you@example.com', 'nazwa lub ty@example.com')}
              maxLength={signup ? USERNAME_MAX : 120}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
          {signup && (
            <span className="text-[0.63rem] faint">
              {t(
                '3–20 characters: lowercase letters, numbers, or underscores. Keep your password safe; recovery is not available yet.',
                '3–20 znaków: małe litery, cyfry lub podkreślniki. Przechowuj hasło w bezpiecznym miejscu; odzyskiwanie nie jest jeszcze dostępne.'
              )}
            </span>
          )}
        </label>
        <label className="field">
          <span className="field-label">{t('Password', 'Hasło')}</span>
          <div className="relative">
            <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
            <input
              className="input has-icon"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              autoComplete={signup ? 'new-password' : 'current-password'}
            />
          </div>
        </label>
        {error && <p className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-[0.78rem] font-semibold text-[var(--danger)]">{error}</p>}
        <button type="submit" className="btn btn-primary w-full" disabled={busy || !accounts}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : null}
          {signup ? t('Create account', 'Utwórz konto') : t('Sign in', 'Zaloguj się')}
        </button>
        <div className="flex items-center justify-between gap-3 pt-1 text-[0.78rem]">
          <button
            type="button"
            className="font-bold text-[var(--accent)]"
            onClick={() => setAuthDialog(signup ? 'signin' : 'signup')}
          >
            {signup ? t('I already have an account', 'Mam już konto') : t('Create an account', 'Załóż konto')}
          </button>
          <button type="button" className="font-bold muted" onClick={() => setAuthDialog(null)}>
            {t('Continue as guest', 'Kontynuuj jako gość')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
