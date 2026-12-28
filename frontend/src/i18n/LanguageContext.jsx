import React, { createContext, useContext, useEffect, useState } from 'react';
import { TRANSLATIONS } from './translations';

const LANG_STORAGE_KEY = 'kingraph_lang';

const LanguageContext = createContext({
  lang: 'en',
  isRtl: false,
  setLang: () => {},
  t: TRANSLATIONS.en,
});

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'ur' ? 'ur' : 'en';
  });

  useEffect(() => {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  }, [lang]);

  const value = {
    lang,
    isRtl: lang === 'ur',
    setLang,
    t: TRANSLATIONS[lang] || TRANSLATIONS.en,
  };

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
