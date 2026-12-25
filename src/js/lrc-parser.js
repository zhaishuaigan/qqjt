/* LRC / 增强型 LRC 解析器（主进程与渲染进程共用） */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LrcParser = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  function parseLrc(text) {
    const out = [];
    const tagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    const wordRe = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
    for (const line of String(text || '').split(/\r?\n/)) {
      const tags = [];
      tagRe.lastIndex = 0;
      let m;
      while ((m = tagRe.exec(line)) !== null) {
        const frac = m[3] ? Number(m[3]) / Math.pow(10, m[3].length) : 0;
        tags.push(Number(m[1]) * 60 + Number(m[2]) + frac);
      }
      if (!tags.length) continue;
      const body = line.replace(tagRe, '').trim();
      const words = [];
      wordRe.lastIndex = 0;
      while ((m = wordRe.exec(body)) !== null) {
        const frac = m[3] ? Number(m[3]) / Math.pow(10, m[3].length) : 0;
        words.push({ time: Number(m[1]) * 60 + Number(m[2]) + frac, index: m.index });
      }
      const plain = body.replace(wordRe, '').trim();
      for (const t of tags) out.push({ time: t, text: plain || '♪', words: words.length ? words : null });
    }
    out.sort((a, b) => a.time - b.time);
    return out;
  }
  return { parseLrc };
});
