/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./index.html", "./app.js", "./data.js"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        espresso: {
          950: '#18120F',
          900: '#221A16',
          800: '#342923',
          700: '#4C3D34',
          600: '#6B584C',
          100: '#EFE7D3',
          50: '#FDFBF4',
        },
        forest: {
          950: '#18120F',
          900: '#221A16',
          800: '#342923',
          700: '#4C3D34',
          600: '#6B584C',
          100: '#EFE7D3',
          50: '#F6F0E0',
        },
        cream: '#FFF9E6',
        gold: '#E6B242',
        surface: '#FDFBF4',
        sugarSafe: '#28C76F',
        sugarWarn: '#FFB800',
        sugarAlert: '#EA5455',
      }
    }
  },
  plugins: [],
};
