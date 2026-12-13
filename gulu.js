import guluConfig from '../gulu-config.js';

const { GULU_SYSTEM_INSTRUCTION, detectGuluLinkTopic } = guluConfig;

function pickLinkTopic(query = '', replyText = '') {
  return detectGuluLinkTopic(query, replyText);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.GEMINI_API_KEY;
  const models = [process.env.GEMINI_MODEL, 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'].filter(Boolean);
  if (!apiKey) {
    return res.status(503).json({ error: 'GEMINI_API_KEY belum diatur di environment server.' });
  }

  const { query, context, history } = req.body || {};
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ error: 'Query tidak boleh kosong.' });
  }

  const contents = [];
  if (Array.isArray(history)) {
    history.slice(-6).forEach(turn => {
      if (turn && turn.text) {
        contents.push({
          role: turn.role === 'model' ? 'model' : 'user',
          parts: [{ text: String(turn.text).slice(0, 700) }]
        });
      }
    });
  }

  const userPayload = `Konteks Pengguna & Data Sugar Check! (gunakan angka ini secara akurat, jangan mengarang):
${JSON.stringify(context || {}, null, 2)}

Pertanyaan pengguna saat ini:
${query}`;

  contents.push({ role: 'user', parts: [{ text: userPayload }] });

  try {
    let geminiRes = null;
    let usedModel = models[0];
    for (const m of models) {
      usedModel = m;
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      geminiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: GULU_SYSTEM_INSTRUCTION }] },
          contents,
          generationConfig: { temperature: 0.35, maxOutputTokens: 1400 }
        })
      });
      if (geminiRes.ok) break;
      if (geminiRes.status !== 404 && geminiRes.status !== 429 && geminiRes.status < 500) break;
    }

    if (!geminiRes || !geminiRes.ok) {
      const errBody = geminiRes ? await geminiRes.text() : 'No response';
      return res.status(502).json({ error: 'Gemini API error', detail: errBody.slice(0, 300) });
    }

    const data = await geminiRes.json();
    const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
    if (!text) {
      return res.status(502).json({ error: 'Respons Gemini kosong.' });
    }

    return res.status(200).json({
      text,
      linkTopic: pickLinkTopic(query, text),
      model: usedModel
    });
  } catch (err) {
    return res.status(500).json({ error: 'Gagal menghubungi Gemini API', detail: String(err.message || err) });
  }
}
