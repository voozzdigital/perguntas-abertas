# Automação no DSH

O ciclo tem duas partes com naturezas diferentes, e vale mantê-las separadas:

| Papel | Onde roda | Por quê |
|---|---|---|
| **Relógio** | GitHub Actions (`.github/workflows/quinzenal.yml`) | roda nos dias 1 e 15 mesmo com o computador desligado, sem depender de sessão aberta |
| **Operador editorial** | tarefa agendada no DSH | lê o lote, reescreve títulos ruins, confere traduções e decide o que entra |

O DSH não substitui o relógio: **fechar o host interrompe o agendamento**. Se a
única programação do projeto for uma tarefa do DSH, um mês de laptop fechado
significa um mês sem lote. Por isso o cron do GitHub existe.

O que o DSH faz melhor é a parte que exige julgamento, e é ali que ele deve
estar.

## Criar a tarefa

No DSH, peça a criação da tarefa ou use a página **Automation tasks**. A regra
fica assim (dias 1 e 15, 08:00 de Brasília, uma conversa nova por execução):

```js
schedule_create({
  title: "Revisar o lote quinzenal de perguntas",
  rrule: "DTSTART;TZID=America/Sao_Paulo:20261201T080000\nRRULE:FREQ=MONTHLY;BYMONTHDAY=1,15;BYHOUR=8;BYMINUTE=0",
  target: "new",
  prompt: "..." // veja abaixo
})
```

A instrução precisa ser autossuficiente: a conversa criada não herda o contexto
desta.

## Instrução da tarefa

```
Revise e publique o lote quinzenal do projeto Perguntas Abertas.

Diretório: /caminho/para/perguntas-abertas

1. Atualize o repositório: git pull --ff-only.
2. Rode `node pipeline/cycle.mjs --run $(date -u +%F)`.
   - Com DEEPSEEK_API_KEY no ambiente, a extração é automática.
   - Sem a chave, o comando gera `data/runs/<data>-pack.md`. Leia o pacote
     inteiro e escreva `data/runs/<data>-extracted.json` no formato do topo de
     `pipeline/extract.mjs`.
3. Revise o resultado como editor, não como revisor de código:
   - descarte perguntas de educação, enfermagem ou saúde pública que não sejam
     psicologia;
   - reescreva títulos vagos ("mais estudos são necessários") ou longos;
   - confira se a citação é uma frase que declara lacuna, e não um resultado;
   - confira as traduções: elas não podem acrescentar conteúdo;
   - confira `why_it_matters` e `what_would_answer` contra o abstract.
   Se rejeitar algo, remova a entrada de `data/runs/<data>-extracted.json`.
4. Rode `node pipeline/validate.mjs --answers data/runs/<data>-extracted.json`
   e, se o lote for válido, `node pipeline/commit.mjs --run <data>` para
   avançar o cursor. Qualquer rejeição por citação não literal deve ser
   investigada, nunca contornada.
5. Rode `npm run check`, `npm run build` e `node tests/build.mjs`.
6. Se houver perguntas publicadas, crie um ramo `lote/<data>`, faça commit de
   `data/` (inclusive `state.json`, `idmap.json` e os arquivos do lote) e abra
   um pull request com `node pipeline/summary.mjs --run <data>` como corpo.
   Nunca faça push direto na main.
7. Responda com: número de perguntas publicadas, quantas rejeitou e por quê,
   e o link do pull request.

Não invente citações, não parafraseie o trecho original e não publique uma
pergunta cujo abstract você não leu.
```

## Quando o cron falhar

- **Sem perguntas novas**: o lote abre um pull request só com `state.json` e o
  resumo. Faça o merge para o cursor avançar; se preferir, feche o PR e o lote
  seguinte reexamina o período (a deduplicação por DOI + frase evita repetição).
- **Falha na API do OpenAlex**: rode `node pipeline/fetch.mjs --run <data>` de
  novo. A paginação usa `--from/--to`; para volumes grandes, configure
  `OPENALEX_API_KEY`.
- **Falha na extração**: o validador rejeita o lote inteiro sem publicar nada. A
  correção é sempre no arquivo de respostas, nunca no validador.

## Rodar agora

A página Automation tasks tem **Run now**, que entrega a instrução sem esperar a
data. Também é possível rodar à mão no terminal, com os mesmos comandos do
passo 2 em diante.
