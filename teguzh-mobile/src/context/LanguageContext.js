import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { translations } from '../i18n/translations';

const LanguageContext = createContext({
  lang: 'en',
  setLang: () => {},
  t: (key) => key,
  toggleLang: () => {},
});

export const LanguageProvider = ({ children }) => {
  const [lang, setLangState] = useState('en');

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem('teguzh_lang')
      .then((savedLanguage) => {
        if (active && translations[savedLanguage]) setLangState(savedLanguage);
      })
      .catch((error) => console.warn('Unable to load saved language preference.', error));
    return () => { active = false; };
  }, []);

  const setLang = useCallback((newLanguage) => {
    if (!translations[newLanguage]) return;
    setLangState(newLanguage);
    AsyncStorage.setItem('teguzh_lang', newLanguage)
      .catch((error) => console.warn('Unable to save language preference.', error));
  }, []);

  const toggleLang = useCallback(() => {
    const languages = Object.keys(translations);
    setLang(languages[(languages.indexOf(lang) + 1) % languages.length]);
  }, [lang, setLang]);

  const t = useCallback((key) => {
    return translations[lang]?.[key] || translations.en?.[key] || key;
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, toggleLang }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLang = () => useContext(LanguageContext);
