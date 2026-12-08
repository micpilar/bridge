/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Fraunces Variable', 'Fraunces', 'Georgia', 'serif'],
        sans: ['Manrope Variable', 'Manrope', 'system-ui', 'sans-serif']
      },
      colors: {
        ink: 'var(--ink)',
        muted: 'var(--muted)',
        surface: 'var(--surface)',
        'surface-2': 'var(--surface-2)',
        felt: 'var(--felt)',
        'felt-2': 'var(--felt-2)',
        gold: 'var(--gold)',
        accent: 'var(--accent)',
        danger: 'var(--danger)'
      },
      borderRadius: {
        '4xl': '2rem'
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' }
        }
      },
      animation: {
        shimmer: 'shimmer 2.8s linear infinite',
        float: 'float 4s ease-in-out infinite'
      }
    }
  },
  plugins: []
};
