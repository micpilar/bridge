import { useEffect, useState } from 'react';
import { Mail, Lock, User, Loader2 } from 'lucide-react';
import { useApp } from '../store';
import { useLang } from '../i18n';
import { Modal } from './Overlay';
import { resendConfirmation, signIn, signUp } from '../auth';

export function AuthDialog() {
  const mode = useApp((state) => state.authDialog);
  const setAuthDialog = useApp((state) => state.setAuthDialog);
  const config = useApp((state) => state.config);
  const notify = useApp((state) => state.notify);
  const { t } = useLang();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkMail, setCheckMail] = useState(false);

  useEffect(() => {
    if (mode) {
      setError(null);
      setCheckMail(false);
      setResent(false);
    }
  }, [mode]);

  if (!mode) return null;
  const signup = mode === 'signup';
  const accounts = config?.accountsEnabled ?? false;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    if (signup) {
      const result = await signUp(email.trim(), password, name.trim() || email.split('@')[0] || 'Bridge Player');
      setBusy(false);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (result.needsConfirmation) {
        setCheckMail(true);
        return;
      }
      notify(t('Welcome to Bridge.', 'Witaj w Bridge.'), 'success');
      setAuthDialog(null);
    } else {
      const result = await signIn(email.trim(), password);
      setBusy(false);
      if (result.error) {
        setError(result.error);
        return;
      }
      notify(t('Signed in. Welcome back.', 'Zalogowano. Witaj ponownie.'), 'success');
      setAuthDialog(null);
    }
  };

  return (
    <Modal
      open
      onClose={() => setAuthDialog(null)}
      title={checkMail ? t('Check your inbox', 'Sprawdź skrzynkę') : signup ? t('Create an account', 'Załóż konto') : t('Welcome back', 'Witaj ponownie')}
      subtitle={
        accounts
          ? t('Accounts are optional. Playing as a guest always works.', 'Konta są opcjonalne. Gra jako gość zawsze działa.')
          : t('Accounts are not configured on this server. You can still play as a guest.', 'Konta nie są skonfigurowane na tym serwerze. Nadal możesz grać jako gość.')
      }
    >
      {checkMail ? (
        <div className="space-y-4">
          <p className="text-sm muted leading-relaxed">
            {t(
              `We sent a confirmation link to ${email}. Open it, then return here to sign in.`,
              `Wysłaliśmy link potwierdzający na ${email}. Otwórz go, a następnie wróć tutaj i zaloguj się.`
            )}
          </p>
          {resent && (
            <p className="rounded-lg bg-[var(--accent-soft)] px-3 py-2 text-[0.78rem] font-semibold text-[var(--accent)]">
              {t('A fresh link is on its way.', 'Nowy link jest w drodze.')}
            </p>
          )}
          <button type="button" className="btn btn-primary w-full" onClick={() => setAuthDialog('signin')}>
            {t('Go to sign in', 'Przejdź do logowania')}
          </button>
          <button
            type="button"
            className="btn btn-secondary w-full"
            disabled={resending}
            onClick={async () => {
              setResending(true);
              setError(null);
              const result = await resendConfirmation(email);
              setResending(false);
              if (result.error) setError(result.error);
              else setResent(true);
            }}
          >
            {resending ? <Loader2 size={16} className="animate-spin" /> : null}
            {t('Resend the confirmation link', 'Wyślij link ponownie')}
          </button>
          {error && <p className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-[0.78rem] font-semibold text-[var(--danger)]">{error}</p>}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {!accounts && (
            <div className="wj-note">
              {t(
                'The server has no Supabase keys. Guest play, solo, and multiplayer all work; ratings and friends are disabled.',
                'Serwer nie ma kluczy Supabase. Gra gościa, solo i multiplayer działają; ranking i znajomi są wyłączone.'
              )}
            </div>
          )}
          {signup && (
            <label className="field">
              <span className="field-label">{t('Display name', 'Nazwa wyświetlana')}</span>
              <div className="relative">
                <User size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
                <input className="input has-icon" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('How should we call you?', 'Jak mamy Cię nazywać?')} maxLength={28} autoComplete="nickname" />
              </div>
            </label>
          )}
          <label className="field">
            <span className="field-label">{t('Email', 'E-mail')}</span>
            <div className="relative">
              <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
              <input className="input has-icon" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" />
            </div>
          </label>
          <label className="field">
            <span className="field-label">{t('Password', 'Hasło')}</span>
            <div className="relative">
              <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
              <input className="input has-icon" type="password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••" autoComplete={signup ? 'new-password' : 'current-password'} />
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
      )}
    </Modal>
  );
}
