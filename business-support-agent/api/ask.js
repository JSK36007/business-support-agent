// Vercel serverless function — proxies AI calls to Google Gemini.
// FREE tier: 15 req/min, 1500 req/day, no credit card required.
// Get key: https://aistudio.google.com/apikey
//
// Required env var: GEMINI_API_KEY
// Set it in Vercel → Project Settings → Environment Variables.

export const config = {
  maxDuration: 60,
};

const GEMINI_MODEL = "gemini-2.0-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(200).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "GEMINI_API_KEY not configured. Get a free key at https://aistudio.google.com/apikey and add it to Vercel → Settings → Environment Variables.",
    });
  }

  // Translate Anthropic-style request to Gemini-style
  const { system, messages, max_tokens, tools } = req.body || {};
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: "Missing messages array" });
  }

  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }],
  }));

  // Augment system prompt to handle missing web search tool
  let systemText = system || "";
  if (tools && tools.length > 0) {
    systemText += "\n\nNOTE: Live web search is unavailable on this deployment. Use your training knowledge to provide best-guess research. For references, cite source CATEGORIES (e.g. 'Indie Hackers community', 'Y Combinator startups', 'TechCrunch reporting') rather than fabricating specific URLs.";
  }

  const geminiBody = {
    contents,
    generationConfig: {
      maxOutputTokens: max_tokens || 2000,
      temperature: 0.7,
      responseMimeType: "text/plain",
    },
  };
  if (systemText) {
    geminiBody.systemInstruction = { parts: [{ text: systemText }] };
  }

  try {
    const upstream = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(geminiBody),
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      console.error("Gemini error:", data);
      return res.status(upstream.status).json({
        error: data.error?.message || "Gemini API error",
        detail: data,
      });
    }

    // Translate Gemini response → Anthropic-shaped response (so frontend stays unchanged)
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join("\n") || "";

    return res.status(200).json({
      content: [{ type: "text", text }],
      stop_reason: data.candidates?.[0]?.finishReason || "end_turn",
      model: GEMINI_MODEL,
    });
  } catch (err) {
    console.error("Proxy error:", err);
    return res.status(502).json({
      error: "Upstream request failed",
      detail: err.message,
    });
  }
}
