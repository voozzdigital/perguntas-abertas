import type { APIRoute } from 'astro';
import { questions } from '../lib/questions';
import { KINDS, TOPICS } from '../lib/taxonomy';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Feed RSS das perguntas mais recentes.
 *
 * @returns Resposta com o XML do feed.
 */
export const GET: APIRoute = () => {
  const site = 'https://perguntasabertas.com.br';
  const items = questions
    .slice(0, 60)
    .map((question) => {
      const url = `${site}/perguntas/${question.id}`;
      const description = `${KINDS[question.kind].label} · ${TOPICS[question.topic]} — ${question.why_it_matters}`;
      return `    <item>
      <title>${escapeXml(question.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${question.provenance.extracted_at}T12:00:00Z`).toUTCString()}</pubDate>
      <description>${escapeXml(description)}</description>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Perguntas Abertas</title>
    <link>${site}</link>
    <description>Perguntas em aberto na psicologia feita no Brasil e na América Latina.</description>
    <language>pt-BR</language>
    <atom:link href="${site}/rss.xml" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
