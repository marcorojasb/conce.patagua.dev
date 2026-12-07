import { createContext } from 'react';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';

/** Título del artículo que se está leyendo: encabeza su ficha (FactStrip). */
export const ArticleTitle = createContext<string | null>(null);

/** «Recorridos interurbanos» → «recorridos-interurbanos», para anclas de sección. */
export function anchorId(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** «2026-12-02» → «2 dic 2026»; lo que no es una fecha ISO queda igual. */
export function readableDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  return `${Number(match[3])} ${MONTH_ABBREVIATIONS[Number(match[2]) - 1]} ${match[1]}`;
}
