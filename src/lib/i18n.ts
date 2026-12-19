import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locales/en.json';
import hi from '../locales/hi.json';
import { setAuthLanguage } from './authI18n';

export type Lang = 'en' | 'hi';
const STORAGE_KEY = 'warmroute.lang';

export function getStoredLang(): Lang | null {
  const v = localStorage.getItem(STORAGE_KEY);
  return v === 'en' || v === 'hi' ? v : null;
}

export function setLang(lang: Lang) {
  localStorage.setItem(STORAGE_KEY, lang);
  document.documentElement.lang = lang;
  setAuthLanguage(lang);
  void i18n.changeLanguage(lang);
}

const initial = getStoredLang() ?? 'en';
document.documentElement.lang = initial;
setAuthLanguage(initial);

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, hi: { translation: hi } },
  lng: initial,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export const intlLocale = (lang: string) => (lang === 'hi' ? 'hi-IN' : 'en-IN');

export default i18n;
