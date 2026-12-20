// Returns the public Supabase settings to the browser.
// The anon key is designed to be public; data is protected by row level security.
export default function handler(_req, res) {
  res.statusCode = 200;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify({
    url: process.env.SUPABASE_URL || "",
    anonKey: process.env.SUPABASE_ANON_KEY || "",
  }));
}
