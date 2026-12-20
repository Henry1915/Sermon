// Returns the public Supabase settings to the browser.
// The anon key is designed to be public; data is protected by row level security.
export default async function handler() {
  return new Response(
    JSON.stringify({
      url: process.env.SUPABASE_URL || "",
      anonKey: process.env.SUPABASE_ANON_KEY || "",
    }),
    { headers: { "content-type": "application/json", "cache-control": "no-store" } },
  );
}
