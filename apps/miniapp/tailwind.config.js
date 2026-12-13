/** Токены дизайн-системы (FE-01): цвета берутся из themeParams Telegram через CSS-переменные. */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: 'var(--tg-theme-bg-color, #ffffff)',
        'bg-secondary': 'var(--tg-theme-secondary-bg-color, #f1f1f4)',
        section: 'var(--tg-theme-section-bg-color, var(--tg-theme-bg-color, #ffffff))',
        text: 'var(--tg-theme-text-color, #000000)',
        hint: 'var(--tg-theme-hint-color, #707579)',
        link: 'var(--tg-theme-link-color, #2481cc)',
        button: 'var(--tg-theme-button-color, #2481cc)',
        'button-text': 'var(--tg-theme-button-text-color, #ffffff)',
        destructive: 'var(--tg-theme-destructive-text-color, #e5484d)',
        success: '#2EAD5B',
        error: '#E5484D',
        brand: '#7C5CFF',
      },
      fontSize: { base: ['16px', '22px'], title: ['22px', '28px'] },
      borderRadius: { card: '16px', btn: '12px' },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
      transitionDuration: { fast: '150ms', base: '250ms' },
    },
  },
  plugins: [],
};
