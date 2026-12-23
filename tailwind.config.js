/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  // Los datos generados no traen clases, y sus listas largas de números
  // (las esquinas, por ejemplo) dejan colgado el buscador de clases.
  content: ['./index.html', './src/**/*.{ts,tsx}', '!./src/data/**/*.generated.ts'],
  // hover: solo con un puntero que de verdad pasa por encima: en pantallas
  // táctiles el :hover queda pegado tras tocar (dos opciones parecen elegidas).
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      // Escala de letras del visor (src/lib/type-scale.ts; el manual la explica y
      // type-scale.test.ts falla si aparece otro tamaño). Solo el tamaño: la
      // interlínea la pone cada uso (leading-*).
      fontSize: {
        nota: '11px',
        detalle: '12px',
        cuerpo: '13px',
        destacado: '15px',
        titulo: '18px',
        insignia: '22px',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
        // Títulos (fichas, diálogos, secciones, cabecera): la letra angosta de la insignia y del logotipo, en 700.
        display: ['"Roboto Condensed"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        // El código y el nombre de la línea en la insignia (RouteBadge).
        condensed: ['"Roboto Condensed"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        border: 'hsl(var(--border) / <alpha-value>)',
        input: 'hsl(var(--input) / <alpha-value>)',
        ring: 'hsl(var(--ring) / <alpha-value>)',
        background: 'hsl(var(--background) / <alpha-value>)',
        foreground: 'hsl(var(--foreground) / <alpha-value>)',
        primary: {
          DEFAULT: 'hsl(var(--primary) / <alpha-value>)',
          foreground: 'hsl(var(--primary-foreground) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary) / <alpha-value>)',
          foreground: 'hsl(var(--secondary-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted) / <alpha-value>)',
          foreground: 'hsl(var(--muted-foreground) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent) / <alpha-value>)',
          foreground: 'hsl(var(--accent-foreground) / <alpha-value>)',
        },
        card: {
          DEFAULT: 'hsl(var(--card) / <alpha-value>)',
          foreground: 'hsl(var(--card-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover) / <alpha-value>)',
          foreground: 'hsl(var(--popover-foreground) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive) / <alpha-value>)',
          foreground: 'hsl(var(--destructive-foreground) / <alpha-value>)',
        },
        // La línea del isotipo (turquesa Biobío): solo la marca.
        live: 'hsl(var(--live) / <alpha-value>)',
        stale: 'hsl(var(--stale) / <alpha-value>)',
        origin: 'hsl(var(--origin) / <alpha-value>)',
        destination: 'hsl(var(--destination) / <alpha-value>)',
        feria: 'hsl(var(--feria) / <alpha-value>)',
        official: 'hsl(var(--official) / <alpha-value>)',
        'map-land': 'hsl(var(--map-land) / <alpha-value>)',
        'control-selected': {
          DEFAULT: 'hsl(var(--control-selected) / <alpha-value>)',
          muted: 'hsl(var(--control-selected-muted) / <alpha-value>)',
        },
      },
      // text-destructive (texto e íconos sobre el fondo) usa --destructive-text;
      // bg-destructive sigue siendo el relleno del botón (index.css).
      textColor: {
        destructive: {
          DEFAULT: 'hsl(var(--destructive-text) / <alpha-value>)',
        },
      },
      // Objetivo táctil mínimo en móvil (40 px).
      minHeight: {
        touch: '2.5rem',
      },
      minWidth: {
        touch: '2.5rem',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'fade-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        'slide-in-right': {
          '0%': { transform: 'translateX(100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        'slide-out-right': {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(100%)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
      },
      animation: {
        'fade-in': 'fade-in 150ms ease-out',
        'sheet-in': 'slide-in-right 220ms cubic-bezier(0.32, 0.72, 0, 1)',
        'sheet-out': 'slide-out-right 200ms cubic-bezier(0.32, 0.72, 0, 1)',
        shimmer: 'shimmer 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [
    require('tailwindcss-animate'),
    // coarse: pantallas que se tocan con el dedo (teléfono, tableta). En la hoja va antes que los
    // anchos: para ganarle a un md:… se escribe md:coarse:….
    ({ addVariant }) => addVariant('coarse', '@media (pointer: coarse)'),
  ],
};
