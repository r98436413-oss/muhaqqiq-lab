export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'مفتاح GEMINI_API_KEY غير مضاف في إعدادات Vercel بعد.' });
  }

  const { url, titleHint } = req.body || {};
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url.trim())) {
    return res.status(400).json({ error: 'يرجى إرسال رابط يوتيوب صحيح.' });
  }

  const prompt = `أنت محلل جنائي وخبير لغة جسد وعلم نفس تحقيقي. حلل فيديو اليوتيوب التالي باللغة العربية الفصيحة المبسّطة، وأعد JSON فقط بدون أي نص خارجه أو علامات markdown:
{"title":"عنوان واضح للفيديو","channel":"اسم القناة إن عُرف","duration":"","category":"تحقيق جنائي","story":"ملخص قصصي مشوّق لما يحدث أو يُناقش في الفيديو","summary":"أهم 3 نقاط مركّزة","cue":"كشف الدلالة النفسية والمغالطات ومؤشرات لغة الجسد (Body Language) المحتملة أو المرصودة مع التوضيح العلمي","forensic":"الدليل المادي أو الثغرة التحقيقية والقاعدة العملية المستخلصة"}
الرابط: ${url.trim()}
${titleHint ? 'عنوان مساعد: ' + String(titleHint).trim() : ''}`;

  const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
  let lastStatus = 500;

  for (const model of models) {
    try {
      const gRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.4,
              responseMimeType: 'application/json'
            }
          })
        }
      );

      lastStatus = gRes.status;
      if (!gRes.ok) {
        if (gRes.status === 429 || gRes.status === 404 || gRes.status >= 500) {
          continue;
        }
        return res.status(gRes.status).json({ error: 'تعذر التحليل من خدمة Gemini.' });
      }

      const data = await gRes.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      return res.status(200).json(parsed);
    } catch (err) {
      continue;
    }
  }

  if (lastStatus === 429) {
    return res.status(429).json({ error: 'تم الوصول إلى الحد اليومي المجاني مؤقتاً. حاول لاحقاً أو غداً.' });
  }
  return res.status(502).json({ error: 'تعذر الاتصال بخدمة التحليل حالياً. حاول مرة أخرى.' });
}
