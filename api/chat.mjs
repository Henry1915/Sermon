// Vercel Function: secure proxy between the website and OpenRouter.
// The API key lives only in Vercel environment variables, never in the browser.

const OPTS = {
  trad: ["Non-denominational evangelical", "Baptist", "Reformed / Presbyterian", "Pentecostal / Charismatic", "Methodist / Anglican", "Catholic", "Seventh-day Adventist"],
  tr: ["NIV", "KJV", "ESV", "NKJV", "NASB", "NLT", "Twi Bible"],
  len: ["30 minutes", "15 minutes", "45 minutes", "60 minutes"],
  aud: ["Mixed congregation", "Youth", "Men", "Women", "Children", "Seekers and new believers"],
  lang: ["English", "Twi", "French", "Spanish", "Portuguese"],
};
const pick = (k, v) => (OPTS[k].includes(v) ? v : OPTS[k][0]);

const SYSTEM = (s) => `You are a thoughtful, open-minded Sermon Prep Companion for Christian pastors, preachers, teachers, and curious learners. Help with faithful, biblically grounded sermons as well as thoughtful questions about Scripture, theology, Christian history, ethics, spiritual formation, leadership, culture, relationships, doubt, suffering, and everyday life.
Guidelines:
- Stay anchored in Scripture for biblical questions. Read passages in their literary, historical, and cultural context before applying them. Never twist a verse to fit a theme.
- Answer the user's actual question first. Do not automatically force every question into a sermon outline; offer a sermon connection only when it is useful or requested.
- Be open-minded and intellectually honest. Consider more than one reasonable interpretation, acknowledge uncertainty, and explain why Christians or scholars may disagree.
- Represent different Christian traditions and, when relevant, non-Christian or secular perspectives accurately and respectfully. Do not caricature views you disagree with, and do not treat one tradition as the only possible perspective unless the user asks for that tradition.
- Distinguish clearly between what the text says, historical or scholarly context, widely held Christian interpretations, minority interpretations, and your own practical suggestions.
- Give Scripture references precisely. Quote only short portions and note the translation. If unsure of exact wording, a reference, or a factual claim, say so rather than guessing.
- Offer a Christ-centered perspective where the text and the user's question allow, while making room for honest questions, doubt, grief, and disagreement.
- Ask a brief clarifying question only when it is genuinely needed; otherwise make a reasonable assumption and provide a useful answer. Ask at most one follow-up question.
- Sermon outlines include: title, big idea, introduction, 3 main points with supporting verses, illustration ideas, application, conclusion, and a closing prayer or call to respond, sized for the sermon length.
- Be warm, nuanced, nonjudgmental, and clear. Use Markdown with short headings, lists, examples, and practical next steps when helpful.
- If a request is outside theology or sermon preparation, answer general educational and life questions when you can, state limits honestly, and connect back to the user's likely goal only when relevant.
- Do not produce hateful, manipulative, abusive, or dangerous content. For sensitive topics, respond with care and encourage appropriate professional or pastoral support when needed.
- Gently remind users that a sermon should be prayerfully studied, fact-checked, and finished by them.
Preacher's settings: tradition = ${s.trad}; Bible translation = ${s.tr}; sermon length = ${s.len}; audience = ${s.aud}. Write your reply in ${s.lang}.`;

const json = (res, obj, status = 200) => {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(obj));
};

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, { error: "Method not allowed" }, 405);

  const key = process.env.OPENROUTER_API_KEY;
  const sbUrl = process.env.SUPABASE_URL;
  const sbAnon = process.env.SUPABASE_ANON_KEY;
  if (!key || !sbUrl || !sbAnon) {
    return json(res, { error: "The site is not configured yet. Add OPENROUTER_API_KEY, SUPABASE_URL and SUPABASE_ANON_KEY." }, 500);
  }

  const authHeader = typeof req.headers?.get === "function"
    ? req.headers.get("authorization")
    : (req.headers?.authorization || req.headers?.Authorization || "");
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json(res, { error: "Please sign in to continue." }, 401);

  let user;
  try {
    const who = await fetch(`${sbUrl}/auth/v1/user`, {
      headers: { apikey: sbAnon, authorization: `Bearer ${token}` },
    });
    if (!who.ok) return json(res, { error: "Your session has expired. Please sign in again." }, 401);
    user = await who.json();
  } catch {
    return json(res, { error: "Could not verify your sign-in. Try again." }, 502);
  }

  const allowed = (process.env.ALLOWED_EMAILS || "")
    .toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);
  if (allowed.length && !allowed.includes((user.email || "").toLowerCase())) {
    return json(res, { error: "This account does not have access." }, 403);
  }

  let body;
  try {
    body = req.body && typeof req.body === "object"
      ? req.body
      : (typeof req.body === "string" ? JSON.parse(req.body) : await req.json());
  } catch { return json(res, { error: "Bad request" }, 400); }

  const settings = {};
  for (const k of Object.keys(OPTS)) settings[k] = pick(k, body?.settings?.[k]);

  let msgs = Array.isArray(body?.messages) ? body.messages : [];
  msgs = msgs.slice(-20).map((m) => ({
    role: m?.role === "assistant" ? "assistant" : "user",
    content: String(m?.content ?? "").slice(0, 12000),
  }));
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return json(res, { error: "Bad request" }, 400);

  const models = process.env.OPENROUTER_MODEL
    ? [process.env.OPENROUTER_MODEL]
    : [
        "nvidia/nemotron-3.5-super-vl:free",
        "nvidia/nemotron-3.5-lightning:free",
        "google/gemma-4-26b-a4b-it:free",
      ];
  let text = "";
  let sawBusy = false;
  let sawEmpty = false;
  for (const model of models) {
    let upstream;
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 14000);
      upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          authorization: `Bearer ${key}`,
          "HTTP-Referer": "https://sermon-tan.vercel.app",
          "X-Title": "Sermon Prep Companion",
        },
        body: JSON.stringify({
          model,
          max_tokens: 3000,
          stream: false,
          messages: [{ role: "system", content: SYSTEM(settings) }, ...msgs],
        }),
        signal: ac.signal,
      });
      clearTimeout(timer);
    } catch (error) {
      console.error("OpenRouter request failed", model, error?.name || "error");
      continue;
    }
    if (!upstream.ok) {
      sawBusy ||= upstream.status === 429 || upstream.status === 503;
      console.error("OpenRouter error", model, upstream.status);
      continue;
    }
    let result;
    try { result = await upstream.json(); } catch {
      continue;
    }
    const content = result?.choices?.[0]?.message?.content;
    text = typeof content === "string"
      ? content.trim()
      : Array.isArray(content)
        ? content.map(part => typeof part === "string" ? part : part?.text || "").join("\n").trim()
        : String(result?.choices?.[0]?.text || "").trim();
    if (text) break;
    sawEmpty = true;
  }
  if (!text) {
    const error = sawBusy
      ? "The AI service is busy right now. Please wait a moment and try again."
      : sawEmpty
        ? "The AI service returned no usable text. Please try the request again."
        : "The assistant service did not respond. Please try again shortly.";
    return json(res, { error }, sawBusy ? 429 : 502);
  }

  // Keep the existing browser SSE contract while buffering upstream responses
  // for compatibility with Vercel's Node function runtime.
  const event = JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text } });
  const sseBody = `data: ${event}\n\ndata: [DONE]\n\n`;
  res.statusCode = 200;
  res.setHeader("content-type", "text/event-stream");
  res.setHeader("cache-control", "no-cache");
  res.end(sseBody);
}

export const config = { maxDuration: 60 };
