import { createContext, useContext, useState, useCallback } from 'react';
import { en } from '../i18n/en.js';
import { am } from '../i18n/am.js';

const LanguageContext = createContext(null);

const dictionaries = { en, am };

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.getItem('teguzh_lang') || 'en');

  const t = useCallback((key) => {
    return dictionaries[lang]?.[key] || dictionaries.en[key] || key;
  }, [lang]);

  const toggleLang = useCallback(() => {
    setLang(prev => {
      const next = prev === 'en' ? 'am' : 'en';
      localStorage.setItem('teguzh_lang', next);
      return next;
    });
  }, []);

  const setLanguage = useCallback((newLang) => {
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
