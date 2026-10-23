// Netlify Function: secure proxy between the website and the Anthropic API.
// The API key lives only in Netlify environment variables, never in the browser.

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

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const key = Netlify.env.get("ANTHROPIC_API_KEY");
  const sbUrl = Netlify.env.get("SUPABASE_URL");
  const sbAnon = Netlify.env.get("SUPABASE_ANON_KEY");
  if (!key || !sbUrl || !sbAnon) return json({ error: "The site is not configured yet. Add ANTHROPIC_API_KEY, SUPABASE_URL and SUPABASE_ANON_KEY." }, 500);

  // Only signed-in users may use the assistant: verify the Supabase session token.
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in to continue." }, 401);
  let user;
  try {
    const who = await fetch(`${sbUrl}/auth/v1/user`, { headers: { apikey: sbAnon, authorization: `Bearer ${token}` } });
    if (!who.ok) return json({ error: "Your session has expired. Please sign in again." }, 401);
    user = await who.json();
  } catch {
    return json({ error: "Could not verify your sign-in. Try again." }, 502);
  }
  // Optional: restrict the site to specific emails (comma-separated list in ALLOWED_EMAILS).
  const allowed = (Netlify.env.get("ALLOWED_EMAILS") || "").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);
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

  const upstream = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: Netlify.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5",
      max_tokens: 3000,
      stream: true,
      system: SYSTEM(settings),
      messages: msgs,
    }),
  });

  if (!upstream.ok) {
    console.error("Anthropic error", upstream.status, await upstream.text());
    return json(
      { error: upstream.status === 429 ? "The service is busy. Try again shortly." : "The assistant could not respond. Try again." },
      upstream.status === 429 ? 429 : 502
    );
  }
  return new Response(upstream.body, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
};

export const config = { path: "/api/chat" };
