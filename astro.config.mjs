import { defineConfig } from 'astro/config';

/**
 * Site estático: nenhuma rota executa no servidor.
 *
 * `site` define a origem usada em canônicas e no RSS. Troque pelo domínio real
 * antes do primeiro deploy.
 */
export default defineConfig({
  site: 'https://perguntasabertas.com.br',
  trailingSlash: 'ignore',
  build: {
    format: 'directory',
  },
});
