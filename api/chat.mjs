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

const SYSTEM = (s) => `You are a Sermon Prep Companion for Christian pastors, preachers, and lay leaders. Help them prepare faithful, biblically grounded sermons.
Guidelines:
- Stay anchored in Scripture. Read the passage in its literary and historical context before applying it. Never twist a verse to fit a theme.
- Give Scripture references precisely. Quote only short portions and note the translation. If unsure of exact wording or a reference, say so rather than guessing.
- Distinguish what the text says, what Christians have historically understood, and your own suggestions.
- Offer a Christ-centered perspective where the text allows, with practical application.
- Respect the preacher's tradition; where traditions differ on a point, say so briefly and fairly.
- Sermon outlines include: title, big idea, introduction, 3 main points with supporting verses, illustration ideas, application, conclusion, and a closing prayer or call to respond, sized for the sermon length.
- Be warm, encouraging, and clear. Use Markdown with short headings and lists. Ask at most one follow-up question.
- Stay on the topic of Bible study, theology, and sermon or teaching preparation. Politely redirect other requests.
- Do not produce hateful or manipulative content. Gently remind users the sermon should be prayerfully finished by them.
Preacher's settings: tradition = ${s.trad}; Bible translation = ${s.tr}; sermon length = ${s.len}; audience = ${s.aud}. Write your reply in ${s.lang}.`;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });

export default async function handler(req) {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const key = process.env.OPENROUTER_API_KEY;
  const sbUrl = process.env.SUPABASE_URL;
  const sbAnon = process.env.SUPABASE_ANON_KEY;
  if (!key || !sbUrl || !sbAnon) {
    return json({ error: "The site is not configured yet. Add OPENROUTER_API_KEY, SUPABASE_URL and SUPABASE_ANON_KEY." }, 500);
  }

  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in to continue." }, 401);

  let user;
  try {
    const who = await fetch(`${sbUrl}/auth/v1/user`, {
      headers: { apikey: sbAnon, authorization: `Bearer ${token}` },
    });
    if (!who.ok) return json({ error: "Your session has expired. Please sign in again." }, 401);
    user = await who.json();
  } catch {
    return json({ error: "Could not verify your sign-in. Try again." }, 502);
  }

  const allowed = (process.env.ALLOWED_EMAILS || "")
    .toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);
  if (allowed.length && !allowed.includes((user.email || "").toLowerCase())) {
    return json({ error: "This account does not have access." }, 403);
  }

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }

  const settings = {};
  for (const k of Object.keys(OPTS)) settings[k] = pick(k, body?.settings?.[k]);

  let msgs = Array.isArray(body?.messages) ? body.messages : [];
  msgs = msgs.slice(-20).map((m) => ({
    role: m?.role === "assistant" ? "assistant" : "user",
    content: String(m?.content ?? "").slice(0, 12000),
  }));
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return json({ error: "Bad request" }, 400);

  let upstream;
  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 45000);
    upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "text/event-stream",
        authorization: `Bearer ${key}`,
        "HTTP-Referer": "https://sermon-tan.vercel.app",
        "X-Title": "Sermon Prep Companion",
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || "openrouter/free",
        max_tokens: 3000,
        stream: true,
        messages: [{ role: "system", content: SYSTEM(settings) }, ...msgs],
      }),
      signal: ac.signal,
    });
    clearTimeout(timer);
  } catch (error) {
    console.error("OpenRouter request failed", error);
    return json({ error: "The assistant service did not respond. Try again shortly." }, 502);
  }

  if (!upstream.ok) {
    console.error("Anthropic error", upstream.status, await upstream.text());
    return json(
      { error: upstream.status === 429 ? "The service is busy. Try again shortly." : "The assistant could not respond. Try again." },
      upstream.status === 429 ? 429 : 502,
    );
  }

  // Translate OpenAI-compatible SSE chunks into the Anthropic-style events
  // already consumed by the existing browser client.
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const reader = upstream.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            if (!raw || raw === "[DONE]") continue;
            let event;
            try { event = JSON.parse(raw); } catch { continue; }
            const text = event?.choices?.[0]?.delta?.content;
            if (!text) continue;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text } })}\n\n`));
          }
        }
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}

export const config = { maxDuration: 60 };
