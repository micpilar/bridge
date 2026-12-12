import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'pl';

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (en: string, pl: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

const LANG_KEY = 'bridge.lang';

function storedLang(): Lang | null {
  const stored = localStorage.getItem(LANG_KEY);
  return stored === 'en' || stored === 'pl' ? stored : null;
}

function systemLang(): Lang {
  return navigator.language.toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

function initialLang(): Lang {
  return storedLang() ?? systemLang();
}

let activeLang: Lang = initialLang();

export function currentLang(): Lang {
  return activeLang;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    activeLang = lang;
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const onChange = () => {
      // An explicit choice wins; follow the browser only until the user picks.
      if (!storedLang()) setLangState(systemLang());
    };
    window.addEventListener('languagechange', onChange);
    return () => window.removeEventListener('languagechange', onChange);
  }, []);

  const setLang = useCallback((next: Lang) => {
    localStorage.setItem(LANG_KEY, next);
    setLangState(next);
  }, []);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      setLang,
      t: (en, pl) => (lang === 'pl' ? pl : en)
    }),
    [lang, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useLang(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useLang must be used inside I18nProvider');
  return value;
}

export function formatNumber(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === 'pl' ? 'pl-PL' : 'en-GB').format(value);
}

export function formatDate(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'pl' ? 'pl-PL' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(date);
}
