/**
 * Requisições HTTP com limite de taxa e novas tentativas.
 *
 * Todas as fontes usadas pelo pipeline são públicas e gratuitas, mas pedem
 * identificação e ritmo moderado. O `mailto` entra na política de uso justo do
 * OpenAlex; o limite de uma requisição por 250 ms mantém o pipeline abaixo de
 * 5 req/s mesmo quando há várias páginas.
 */

const USER_AGENT = 'perguntas-abertas/0.1 (projeto academico; contato no README)';
const MIN_INTERVAL_MS = 250;

let lastRequestAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Busca uma URL e devolve o JSON já decodificado.
 *
 * @param {string} url Endereço absoluto.
 * @param {object} [options] `attempts` (padrão 4) e `timeoutMs` (padrão 30 s).
 * @returns {Promise<any>} Corpo da resposta decodificado.
 */
export async function getJson(url, options = {}) {
  const attempts = options.attempts ?? 4;
  const timeoutMs = options.timeoutMs ?? 30_000;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastRequestAt));
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();

    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.status === 429 || response.status >= 500) {
        if (attempt === attempts) {
          throw new Error(`HTTP ${response.status} em ${url}`);
        }
        await sleep(1_000 * 2 ** (attempt - 1));
        continue;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} em ${url}`);
      }

      return await response.json();
    } catch (error) {
      if (attempt === attempts) throw error;
      await sleep(1_000 * 2 ** (attempt - 1));
    }
  }

  throw new Error(`Falha ao buscar ${url}`);
}
