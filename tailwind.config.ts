import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

// all in fixtures is set to tailwind v3 as interims solutions

const config: Config = {
    darkMode: ["class"],
    // En táctil un toque deja aplicado el `hover:` hasta el siguiente toque.
    // Así solo se generan para dispositivos con puntero de verdad.
    future: { hoverOnlyWhenSupported: true },
    content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    // Los mapas de color con nombre viven en `lib/utils` (design.md: estados,
    // tipos de contacto, avatares…). Sin escanearlos, una clase que solo sale
    // ahí no se genera y el color desaparece sin avisar.
    "./lib/**/*.{js,ts,jsx,tsx}",
    "./hooks/**/*.{js,ts,jsx,tsx}",
    "./contexts/**/*.{js,ts,jsx,tsx}",
    "*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
  	// Los tokens de `app/globals.css` guardan solo los componentes («L C H»),
  	// así que se envuelven aquí. El `<alpha-value>` es lo que hace que sigan
  	// funcionando los modificadores de opacidad (`bg-primary/10`,
  	// `border-border/50`): Tailwind lo sustituye por el valor que toque.
  	extend: {
  		fontFamily: {
  			sans: ["'Figtree Variable'", 'ui-sans-serif', 'system-ui', 'sans-serif'],
  			display: ["'Bricolage Grotesque Variable'", "'Figtree Variable'", 'ui-sans-serif', 'system-ui', 'sans-serif'],
  			mono: ["'JetBrains Mono'", 'ui-monospace', 'SFMono-Regular', 'monospace'],
  		},
  		transitionTimingFunction: {
  			// Curva de entrada/salida de paneles y hojas. Con nombre propio: la
  			// forma arbitraria equivalente lleva comas y Tailwind la marca como
  			// ambigua al escanear el contenido.
  			panel: 'cubic-bezier(0.2, 0, 0, 1)',
  		},
  		colors: {
  			background: 'oklch(var(--background) / <alpha-value>)',
  			foreground: 'oklch(var(--foreground) / <alpha-value>)',
  			card: {
  				DEFAULT: 'oklch(var(--card) / <alpha-value>)',
  				foreground: 'oklch(var(--card-foreground) / <alpha-value>)'
  			},
  			popover: {
  				DEFAULT: 'oklch(var(--popover) / <alpha-value>)',
  				foreground: 'oklch(var(--popover-foreground) / <alpha-value>)'
  			},
  			primary: {
  				DEFAULT: 'oklch(var(--primary) / <alpha-value>)',
  				foreground: 'oklch(var(--primary-foreground) / <alpha-value>)'
  			},
  			secondary: {
  				DEFAULT: 'oklch(var(--secondary) / <alpha-value>)',
  				foreground: 'oklch(var(--secondary-foreground) / <alpha-value>)'
  			},
  			muted: {
  				DEFAULT: 'oklch(var(--muted) / <alpha-value>)',
  				foreground: 'oklch(var(--muted-foreground) / <alpha-value>)'
  			},
  			accent: {
  				DEFAULT: 'oklch(var(--accent) / <alpha-value>)',
  				foreground: 'oklch(var(--accent-foreground) / <alpha-value>)'
  			},
  			destructive: {
  				DEFAULT: 'oklch(var(--destructive) / <alpha-value>)',
  				foreground: 'oklch(var(--destructive-foreground) / <alpha-value>)'
  			},
  			// Estados (design.md §3.1). El token a secas es texto (4,5:1);
  			// `fill` es la mancha o el punto (3:1).
  			ok: {
  				DEFAULT: 'oklch(var(--ok) / <alpha-value>)',
  				fill: 'oklch(var(--ok-fill) / <alpha-value>)'
  			},
  			warn: {
  				DEFAULT: 'oklch(var(--warn) / <alpha-value>)',
  				fill: 'oklch(var(--warn-fill) / <alpha-value>)'
  			},
  			bad: {
  				DEFAULT: 'oklch(var(--bad) / <alpha-value>)',
  				fill: 'oklch(var(--bad-fill) / <alpha-value>)'
  			},
  			border: 'oklch(var(--border) / <alpha-value>)',
  			input: 'oklch(var(--input) / <alpha-value>)',
  			ring: 'oklch(var(--ring) / <alpha-value>)',
  			chart: {
  				'1': 'oklch(var(--chart-1) / <alpha-value>)',
  				'2': 'oklch(var(--chart-2) / <alpha-value>)',
  				'3': 'oklch(var(--chart-3) / <alpha-value>)',
  				'4': 'oklch(var(--chart-4) / <alpha-value>)',
  				'5': 'oklch(var(--chart-5) / <alpha-value>)'
  			},
  			sidebar: {
  				DEFAULT: 'oklch(var(--sidebar-background) / <alpha-value>)',
  				foreground: 'oklch(var(--sidebar-foreground) / <alpha-value>)',
  				primary: 'oklch(var(--sidebar-primary) / <alpha-value>)',
  				'primary-foreground': 'oklch(var(--sidebar-primary-foreground) / <alpha-value>)',
  				accent: 'oklch(var(--sidebar-accent) / <alpha-value>)',
  				'accent-foreground': 'oklch(var(--sidebar-accent-foreground) / <alpha-value>)',
  				border: 'oklch(var(--sidebar-border) / <alpha-value>)',
  				ring: 'oklch(var(--sidebar-ring) / <alpha-value>)'
  			}
  		},
  		borderRadius: {
  			// Escala del sistema (design.md §3.3). `xl` es el techo: lo usan las
  			// superficies grandes —hojas, diálogos, el visor de facturas—, y por
  			// eso se define aquí en vez de heredar el de Tailwind, que a 12px se
  			// quedaba por debajo de `lg` en cuanto `--radius` subía.
  			sm: 'calc(var(--radius) - 4px)',
  			md: 'calc(var(--radius) - 2px)',
  			lg: 'var(--radius)',
  			xl: 'calc(var(--radius) + 4px)'
  		},
  		keyframes: {
  			'accordion-down': {
  				from: {
  					height: '0'
  				},
  				to: {
  					height: 'var(--radix-accordion-content-height)'
  				}
  			},
  			'accordion-up': {
  				from: {
  					height: 'var(--radix-accordion-content-height)'
  				},
  				to: {
  					height: '0'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out'
  		}
  	}
  },
  plugins: [tailwindcssAnimate],
};
export default config;
