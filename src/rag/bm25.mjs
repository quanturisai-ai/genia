/**
 * BM25 simplificado (lexical, zero deps) para catálogo GSV.
 */

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);
}

/**
 * @param {Array<{ textoBusca: string }>} docs
 */
export function buildBm25Index(docs) {
  const N = docs.length || 1;
  const df = new Map();
  const docTokens = docs.map((d) => {
    const tokens = [...new Set(tokenize(d.textoBusca))];
    for (const t of tokens) df.set(t, (df.get(t) || 0) + 1);
    return tokens;
  });
  const avgdl =
    docTokens.reduce((s, t) => s + t.length, 0) / N || 1;
  const k1 = 1.2;
  const b = 0.75;

  return {
    search(query, k = 5) {
      const qTokens = tokenize(query);
      if (!qTokens.length) return [];
      const scores = [];
      for (let i = 0; i < docs.length; i++) {
        const tokens = docTokens[i];
        const dl = tokens.length || 1;
        const tf = new Map();
        for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
        let score = 0;
        for (const qt of qTokens) {
          const n = df.get(qt) || 0;
          if (!n) continue;
          const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
          const f = tf.get(qt) || 0;
          const denom = f + k1 * (1 - b + (b * dl) / avgdl);
          score += idf * ((f * (k1 + 1)) / (denom || 1));
        }
        if (score > 0) scores.push({ index: i, score });
      }
      scores.sort((a, b) => b.score - a.score);
      return scores.slice(0, k).map((s) => ({
        ...docs[s.index],
        score: s.score,
      }));
    },
  };
}
