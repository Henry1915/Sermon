// Returns the public Supabase settings to the browser.
// The anon key is designed to be public; data is protected by row level security.
export default async () =>
  new Response(
    JSON.stringify({ url: Netlify.env.get("SUPABASE_URL") || "", anonKey: Netlify.env.get("SUPABASE_ANON_KEY") || "" }),
    { headers: { "content-type": "application/json", "cache-control": "no-store" } }
  );

export const config = { path: "/api/config" };
