# Automação com o Claude

O ciclo tem dois momentos com naturezas diferentes, e cada um tem seu relógio:

| Quando (Brasília) | Quem | O que faz |
|---|---|---|
| dias **1 e 15**, 08:00 | GitHub Actions + API do Claude | coleta, extrai e abre um **pull request** |
| dias **2 e 16**, 08:00 | tarefa agendada do Claude | revisa o PR, corrige títulos e traduções, roda as verificações e faz o **merge** |

O cron do GitHub roda mesmo com o computador desligado; a tarefa do Claude
entra no dia seguinte, onde a decisão editorial acontece. Nada é publicado sem
passar pelos dois — e nenhum dos dois faz push direto na `main`.

Se o cron falhar ou não abrir PR, a tarefa roda o ciclo ela mesma e abre o pull
request, para o lote não ficar sem publicação.

## Extração (GitHub Actions)

`pipeline/extract.mjs --api` chama a Messages API do Claude com **saída
estruturada** (`output_config.format` com JSON Schema). A API garante JSON
válido, com `kind` e `topic` dentro da taxonomia; o validador continua sendo a
única autoridade sobre a citação literal.

- Modelo padrão: `claude-sonnet-5-5`. Para baratear, `EXTRACT_MODEL=claude-haiku-5-5`;
  para lotes difíceis, `claude-opus-5-5`.
- Para comparar com o DeepSeek no mesmo lote:
  `EXTRACT_PROVIDER=deepseek node pipeline/extract.mjs --input … --api --out /tmp/ds.json`.
- O campo `model` em `data/runs/<data>-extracted.json` registra qual modelo
  extraiu cada lote (proveniência).

## Revisão (tarefa agendada do Claude)

Crie a tarefa no Claude com repetição nos dias 2 e 16, às 08:00 de Brasília
(`CRON_TZ=America/Sao_Paulo 0 8 2,16 * *`), uma sessão nova por execução. A
sessão precisa de acesso de escrita ao repositório `voozzdigital/perguntas-abertas`
(para `gh pr` e push de ramo). A instrução precisa ser autossuficiente: a
sessão criada não herda o contexto da conversa onde foi configurada.

### Instrução da tarefa

```
Revise e publique o lote quinzenal do projeto Perguntas Abertas.

Repositório: https://github.com/voozzdigital/perguntas-abertas
(anexe com acesso de escrita e clone antes de começar)

1. Atualize: git pull --ff-only.
2. Procure o pull request do lote:
   gh pr list --state open --json number,title,headRefName
   - Se houver um PR de lote, faça checkout dele e revise.
   - Se não houver, rode `node pipeline/cycle.mjs --run $(date -u +%F)`.
     Sem ANTHROPIC_API_KEY no ambiente, o ciclo gera
     data/runs/<data>-pack.md: leia o pacote e escreva você mesmo
     data/runs/<data>-extracted.json no formato do topo de
     pipeline/extract.mjs (campo "model" com o seu nome de modelo), depois
     rode validate.mjs e commit.mjs. Revise o resultado e crie o PR (passo 5).

3. Revise como editor, não como revisor de código:
   - descarte só perguntas que não envolvem psicologia de nenhuma forma
     (pedagogia ou didática sem dimensão psicológica, currículo, ensino de
     enfermagem, engenharia, dados jurídico-administrativos). Educação, saúde
     e outras áreas ficam quando a lacuna toca um processo ou construto
     psicológico (aprendizagem, motivação, desenvolvimento, saúde mental,
     transtornos do neurodesenvolvimento, atuação do psicólogo);
   - reescreva títulos vagos ("mais estudos são necessários") ou longos;
   - confirme que a citação declara uma lacuna, e não um resultado;
   - confira as traduções: elas não podem acrescentar conteúdo;
   - confira `why_it_matters` e `what_would_answer` contra o abstract.
   Se remover uma pergunta, apague o arquivo em data/questions/ e a entrada
   correspondente em data/runs/<data>-extracted.json.

4. Rode `node pipeline/check-data.mjs`, `npm run build` e `node tests/build.mjs`.
   Qualquer rejeição por citação não literal deve ser investigada, nunca
   contornada.

5. Se você criou o PR, use `node pipeline/summary.mjs --run <data>` como corpo.
   Faça commit apenas em data/ e nunca na main.

6. Faça o merge com squash e apague o ramo:
   gh pr merge <número> --squash --delete-branch

7. Responda com: número de perguntas publicadas, quantas rejeitou e por quê,
   e o link do PR.

Não invente citações, não parafraseie o trecho original e não publique uma
pergunta cujo abstract você não leu.
```

## Configuração necessária

- **Secret `ANTHROPIC_API_KEY`** no repositório (Settings → Secrets and
  variables → Actions): sem ele o cron não extrai nada e não abre PR; a tarefa
  do Claude assume o ciclo completo.
- **Variáveis opcionais**: `EXTRACT_MODEL`, `EXTRACT_PROVIDER`,
  `OPENALEX_MAILTO` (identificação no uso justo) e `OPENALEX_API_KEY`
  (paginação acima de 10 mil resultados).
- `DEEPSEEK_API_KEY` pode continuar cadastrado; só é usado com
  `EXTRACT_PROVIDER=deepseek` ou se não houver chave do Claude.
- **Permissão de escrita** para o `GITHUB_TOKEN` já está declarada nos workflows
  (`contents: write`, `pull-requests: write`).

## Quando o cron falhar

- **Sem perguntas novas**: o lote abre um PR só com `state.json` e o resumo.
  Faça o merge para o cursor avançar; se preferir, feche o PR e o lote seguinte
  reexamina o período (a deduplicação por DOI + frase evita repetição).
- **Falha na API do OpenAlex**: rode `node pipeline/fetch.mjs --run <data>` de
  novo. A paginação usa `--from/--to`.
- **Perguntas rejeitadas pelo validador**: no ciclo automático, elas ficam de
  fora e aparecem no resumo do PR (seção de rejeitadas); o lote segue para
  revisão. Se valer a pena recuperar uma, a correção é no arquivo de respostas,
  nunca no validador. Rodando `validate.mjs` à mão, sem `--allow-rejections`,
  qualquer rejeição continua encerrando com erro.
- **`max_tokens` na extração**: reduza `EXTRACT_BATCH` (artigos por chamada) ou
  aumente `EXTRACT_MAX_TOKENS`.
