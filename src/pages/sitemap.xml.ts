import type { APIRoute } from 'astro';
import { questions } from '../lib/questions';

/** Mapa do site para mecanismos de busca. */
export const GET: APIRoute = () => {
  const site = 'https://perguntasabertas.com.br';
  const pages = ['/', '/perguntas', '/metodo', '/fontes', '/sobre'];

  const urls = [
    ...pages.map((path) => `  <url><loc>${site}${path}</loc></url>`),
    ...questions.map(
      (question) =>
        `  <url><loc>${site}/perguntas/${question.id}</loc><lastmod>${question.provenance.extracted_at}</lastmod></url>`,
    ),
  ].join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
