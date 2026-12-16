# Perguntas Abertas

[**perguntasabertas.com.br**](https://perguntasabertas.com.br)

![Página inicial do Perguntas Abertas](docs/captura-home.png)

Acervo aberto de perguntas em aberto na psicologia feita no Brasil e na América
Latina. Cada pergunta é um trecho **literal** de um artigo ou preprint, em que
os autores declaram o que ainda não se sabe, com a fonte citada.

O site é estático: não há banco de dados, servidor, cadastro, anúncio nem
pagamento. O acervo é uma pasta de arquivos JSON versionados no repositório.

## Como está organizado

```
data/questions/<id>.json   uma pergunta por arquivo (fonte da verdade)
data/runs/<data>-*.json    lote: extração, validação e procedência
data/state.json            cursor de coleta
data/idmap.json            mapa estável doi+frase → id
pipeline/                  coleta, triagem, extração, validação
src/                       site Astro (build estático)
tests/                     verificação de fumaça do site publicado
```

```
OpenAlex ──► fetch ──► screen ──► extract ──► validate ──► data/questions/
                │                     │
                │                     └── citação conferida contra o abstract
                └── cursor em data/state.json

data/questions/ ──► Astro build ──► Vercel (CDN)
```

## Rodar localmente

Requer Node 24 ou superior.

```sh
npm install
npm run dev          # http://localhost:4321
npm run build        # gera dist/
npm run check        # valida o acervo sem rede
npm run smoke        # testa o site servido em http://127.0.0.1:4321
```

Para rodar o `smoke` é preciso servir o build em outro terminal:

```sh
python3 -m http.server 4321 --directory dist
```

O teste usa o Chrome do sistema (ajuste `CHROME_PATH` se necessário).

## Rodar um lote

Um lote novo é publicado a cada quinze dias.

```sh
# ciclo completo; com ANTHROPIC_API_KEY a extração é automática (Claude)
npm run cycle -- --run 2026-12-15

# ou passo a passo
node pipeline/fetch.mjs --run 2026-12-15
node pipeline/screen.mjs --input data/runs/2026-12-15-candidates.json
node pipeline/extract.mjs --input data/runs/2026-12-15-shortlist.json --api
node pipeline/validate.mjs --answers data/runs/2026-12-15-extracted.json
node pipeline/commit.mjs --run 2026-12-15
npm run check
npm run build
```

O cursor de coleta (`data/state.json`) só avança no `commit.mjs`, depois que o
lote foi validado. Se a extração falhar, o período é relido no ciclo seguinte em
vez de ser perdido.

A extração usa o Claude (`claude-sonnet-5-5` por padrão) com saída
estruturada: a API devolve sempre JSON no esquema esperado, com tipo e tema
dentro da taxonomia. Variáveis:

| Variável | Para quê |
|---|---|
| `ANTHROPIC_API_KEY` | chave da API do Claude (secret) |
| `EXTRACT_MODEL` | outro modelo, ex.: `claude-haiku-5-5` (mais barato) ou `claude-opus-5-5` |
| `EXTRACT_PROVIDER` | `deepseek` para voltar ao DeepSeek (`DEEPSEEK_API_KEY`) |
| `EXTRACT_BATCH`, `EXTRACT_MAX_TOKENS` | artigos por chamada e teto de saída |

Sem chave de API, o passo de extração gera um **pacote de leitura** em
Markdown (`data/runs/<data>-pack.md`). Um agente ou uma pessoa lê o pacote,
escreve `data/runs/<data>-extracted.json` e o mesmo validador confere o
resultado. É esse caminho que a tarefa agendada de revisão usa — veja
[`docs/automacao-claude.md`](docs/automacao-claude.md).

### O que o validador garante

- a citação existe, palavra por palavra, no abstract do artigo;
- o tipo de lacuna e o tema estão na taxonomia;
- citações em outro idioma têm tradução;
- o mesmo trecho do mesmo artigo não entra duas vezes;
- o id é estável entre execuções (`data/idmap.json`).

No lote de referência, 19.733 frases de 2.401 abstracts geraram 194 candidatas
(1%) e 30 perguntas publicadas (15% das candidatas). O funil é intencionalmente
estreito: é melhor publicar 15 perguntas boas do que 80 genéricas.

## O modelo de dados

```json
{
  "id": "q-2026-0003",
  "title": "Os sintomas cognitivos e somáticos da depressão variam ao longo do dia?",
  "quote": "Although diurnal mood variation is well documented in MDD, ...",
  "quote_pt": "Embora a variação diurna do humor esteja bem documentada ...",
  "language": "en",
  "kind": "fenomeno_pouco_estudado",
  "topic": "psicologia-clinica",
  "population": "adultos com transtorno depressivo maior",
  "constructs": ["depressão", "variação diurna", "sintomas somáticos"],
  "why_it_matters": "…",
  "what_would_answer": "…",
  "source": { "doi": "…", "authors": ["…"], "venue": "…", "year": 2026, "…": "…" },
  "status": "aberta",
  "provenance": { "run": "2026-12-01", "model": "…", "review": "manual", "confidence": 0.82 }
}
```

Os tipos de lacuna (`kind`) e os temas (`topic`) estão em
[`src/lib/taxonomy.ts`](src/lib/taxonomy.ts) e em
[`pipeline/validate.mjs`](pipeline/validate.mjs). Mudar um deles exige atualizar
os dois.

## Publicar

O deploy é o padrão do Vercel para Astro: importe o repositório, aceite as
configurações detectadas (`npm run build`, saída `dist/`) e cada merge na branch
principal publica. Não há função de servidor.

O domínio já está configurado nos quatro lugares que precisam dele: `site` em
[`astro.config.mjs`](astro.config.mjs), `public/robots.txt`,
[`src/pages/sitemap.xml.ts`](src/pages/sitemap.xml.ts) e
[`src/pages/rss.xml.ts`](src/pages/rss.xml.ts). O contato publicado é
`contato@perguntasabertas.com.br` ([`src/pages/sobre.astro`](src/pages/sobre.astro)).
Ao trocar o domínio, mude os quatro de uma vez.

No Vercel, adicione `perguntasabertas.com.br` como domínio do projeto e crie os
registros DNS que ele indicar (normalmente `A` no apex e `CNAME` em `www`).

O plano Hobby do Vercel é gratuito para uso pessoal e não comercial. Se o
projeto passar a ter financiamento ou cobrança, use Cloudflare Pages ou GitHub
Pages — ambos servem o mesmo `dist/` sem essa restrição.

## Custo

| Item | Custo |
|---|---|
| GitHub (repositório público) | US$ 0 |
| GitHub Actions | US$ 0 (minutos ilimitados em repositório público) |
| Vercel Hobby | US$ 0 |
| Extração por lote (Claude Sonnet 5.5) | ~US$ 0,30–1,00 |
| 26 lotes por ano | ~US$ 8–26 |
| Domínio (opcional) | ~US$ 10–15/ano |

## Automação

- **Relógio:** [`.github/workflows/quinzenal.yml`](.github/workflows/quinzenal.yml)
  roda nos dias 1 e 15, executa o ciclo e abre um pull request. Nada é publicado
  sem revisão e merge.
- **Operador:** uma tarefa agendada do Claude roda nos dias 2 e 16, revisa o PR
  do dia anterior, corrige títulos e traduções, roda as verificações e faz o
  merge. Se não houver PR, ela executa o ciclo e abre um. O roteiro está em
  [`docs/automacao-claude.md`](docs/automacao-claude.md).

O job do GitHub roda mesmo com o computador desligado; a tarefa do Claude entra
no dia seguinte, onde a decisão editorial acontece.

## Limites

- Só o abstract é lido; lacunas que aparecem apenas na discussão ficam de fora.
- O OpenAlex não cobre toda a produção latino-americana.
- O abstract costuma vir em inglês mesmo quando o artigo é em português.
- A classificação de campo do OpenAlex traz ruído (educação, enfermagem, saúde
  pública); a revisão humana descarta o que não é psicologia.
- O acervo não avalia a qualidade dos artigos e não afirma que a lacuna continua
  aberta hoje.

## Licença

Código sob [MIT](LICENSE). Texto do site sob CC BY 4.0. Os trechos citados
pertencem aos autores e seguem a licença de cada artigo, indicada na página da
pergunta.
