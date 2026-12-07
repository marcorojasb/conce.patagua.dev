import { createContext } from 'react';

/**
 * Edición impresa del manual (src/wiki/manual-print.tsx, de donde sale su
 * PDF): en papel no hay nada que abrir, así que una sección colapsable de un
 * artículo va abierta, como una sección más.
 */
export const PrintEdition = createContext(false);
