/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 50:'#f0f4fa',100:'#dce6f5',200:'#b8cde9',300:'#89aad8',400:'#5a84c3',500:'#3664af',600:'#264c94',700:'#1e3d7a',800:'#1B4F8A',900:'#0F2D52',950:'#081929' },
        gold: { 50:'#fdf9ed',100:'#f9f0d1',200:'#f2dfa0',300:'#e9c96a',400:'#e0b340',500:'#C9AA71',600:'#b8892a',700:'#9a6e22',800:'#7d5820',900:'#66481f' },
      },
      fontFamily: { sans: ['DM Sans','system-ui','sans-serif'] },
      animation: { 'fade-in':'fadeIn 0.3s ease-out','slide-up':'slideUp 0.3s ease-out' },
      keyframes: {
        fadeIn: { '0%':{opacity:'0'},'100%':{opacity:'1'} },
        slideUp: { '0%':{opacity:'0',transform:'translateY(12px)'},'100%':{opacity:'1',transform:'translateY(0)'} },
      },
    },
  },
  plugins: [],
};
