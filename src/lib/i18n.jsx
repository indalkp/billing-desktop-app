import { createContext, useContext, useState, useCallback } from 'react';
import en from '../locales/en.json';
import hi from '../locales/hi.json';
import glossaryEn from '../locales/glossary.en.json';
import glossaryHi from '../locales/glossary.hi.json';

const DICTS = { en, hi };
const GLOSSARIES = { en: glossaryEn, hi: glossaryHi };

const I18nContext = createContext(null);

export function I18nProvider({ children, initialLang = 'en' }) {
  const [lang, setLang] = useState(initialLang);

  const t = useCallback(
    (key) => {
      const dict = DICTS[lang] || DICTS.en;
      return dict[key] || DICTS.en[key] || key;
    },
    [lang]
  );

  const glossary = useCallback(
    (term) => {
      const g = GLOSSARIES[lang] || GLOSSARIES.en;
      return g[term] || GLOSSARIES.en[term] || null;
    },
    [lang]
  );

  return <I18nContext.Provider value={{ lang, setLang, t, glossary }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
