import { createContext, useContext } from 'react';
import { fr } from './catalog';
export type Locale = 'en' | 'fr';
export const LanguageContext = createContext<Locale>('en');
const dictionaries: Record<Locale, Record<string, string>> = { en: {}, fr };
export function useLabels() {
  const lang = useContext(LanguageContext);
  return (caption: string) => dictionaries[lang][caption] ?? caption;
}
