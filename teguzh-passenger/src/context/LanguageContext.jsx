import { createContext, useContext, useState, useCallback } from 'react';
import { en } from '../i18n/en.js';
import { am } from '../i18n/am.js';
import { om } from '../i18n/om.js';

const LanguageContext = createContext(null);
const dictionaries = { en, am, om };
const supportedLanguages = Object.keys(dictionaries);

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => {
    const storedLanguage = localStorage.getItem('teguzh_lang');
    return supportedLanguages.includes(storedLanguage) ? storedLanguage : 'en';
  });

  const t = useCallback((key) => {
    return dictionaries[lang]?.[key] || dictionaries.en[key] || key;
  }, [lang]);

  const toggleLang = useCallback(() => {
    setLang(prev => {
      const currentIndex = supportedLanguages.indexOf(prev);
      const next = supportedLanguages[(currentIndex + 1) % supportedLanguages.length];
      localStorage.setItem('teguzh_lang', next);
      return next;
    });
  }, []);

  const setLanguage = useCallback((newLang) => {
    if (!supportedLanguages.includes(newLang)) return;
    setLang(newLang);
    localStorage.setItem('teguzh_lang', newLang);
  }, []);

  return (
    <LanguageContext.Provider value={{ lang, t, toggleLang, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLang must be used within a LanguageProvider');
  return context;
}
