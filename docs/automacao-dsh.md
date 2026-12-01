# Automação no DSH

O ciclo tem dois momentos com naturezas diferentes, e cada um tem seu relógio:

| Quando (Brasília) | Quem | O que faz |
|---|---|---|
| dias **1 e 15**, 08:00 | GitHub Actions | coleta, extrai com a API e abre um **pull request** |
| dias **2 e 16**, 08:00 | tarefa agendada no DSH | revisa o PR, corrige títulos e traduções, roda as verificações e faz o **merge** |

O cron do GitHub roda mesmo com o computador desligado; o DSH entra no dia
seguinte, onde a decisão editorial acontece. Nada é publicado sem passar pelos
dois — e nenhum dos dois faz push direto na `main`.

Se o cron falhar ou não abrir PR, a tarefa do DSH roda o ciclo ela mesma e abre
o pull request, para o lote não ficar sem publicação.

## Criar a tarefa

A regra fica assim (dias 2 e 16, 08:00 de Brasília, uma conversa nova por
execução):

```js
schedule_create({
  title: "Revisar o lote quinzenal de perguntas",
  rrule: "DTSTART;TZID=America/Sao_Paulo:20261216T080000\nRRULE:FREQ=MONTHLY;BYMONTHDAY=2,16;BYHOUR=8;BYMINUTE=0",
  target: "new",
  prompt: "..." // veja abaixo
})
```

A instrução precisa ser autossuficiente: a conversa criada não herda o contexto
desta.

## Instrução da tarefa

```
Revise e publique o lote quinzenal do projeto Perguntas Abertas.

Repositório: /home/oareinis/deepseek-harness/Apps/perguntas-abertas
Remoto: https://github.com/voozzdigital/perguntas-abertas

1. Atualize: git pull --ff-only.
2. Procure o pull request do lote:
   gh pr list --state open --json number,title,headRefName
   - Se houver um PR de lote, faça checkout dele e revise.
   - Se não houver, rode `node pipeline/cycle.mjs --run $(date -u +%F)`,
     revise o resultado e crie o PR você mesmo (passo 5).

3. Revise como editor, não como revisor de código:
   - descarte perguntas de educação, enfermagem ou saúde pública que não sejam
     psicologia;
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

- **Secret `DEEPSEEK_API_KEY`** no repositório: sem ele o cron não extrai nada e
  não abre PR; a tarefa do DSH assume o ciclo completo.
- **Variáveis opcionais**: `OPENALEX_MAILTO` (identificação no uso justo) e
  `OPENALEX_API_KEY` (paginação acima de 10 mil resultados).
- **Permissão de escrita** para o `GITHUB_TOKEN` já está declarada nos workflows
  (`contents: write`, `pull-requests: write`).

## Quando o cron falhar

- **Sem perguntas novas**: o lote abre um PR só com `state.json` e o resumo.
  Faça o merge para o cursor avançar; se preferir, feche o PR e o lote seguinte
  reexamina o período (a deduplicação por DOI + frase evita repetição).
- **Falha na API do OpenAlex**: rode `node pipeline/fetch.mjs --run <data>` de
  novo. A paginação usa `--from/--to`.
- **Falha na extração**: o validador rejeita o lote inteiro sem publicar nada. A
  correção é sempre no arquivo de respostas, nunca no validador.

## Rodar agora

A página Automation tasks tem **Run now**, que entrega a instrução sem esperar a
data. Também é possível rodar à mão no terminal, com os mesmos comandos do
passo 2 em diante.
