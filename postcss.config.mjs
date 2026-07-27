// Configuração do PostCSS: só o plugin do Tailwind v4 (que já cuida de
// tudo — autoprefixer etc vêm embutidos nele, não precisa listar mais nada).
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
