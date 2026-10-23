# Sermon Prep Companion

A website where signed-in preachers study Scripture and prepare sermons with AI.
Sign in with Google or email; saved sermons, notes, and reading plans sync across devices.

## Files
- `public/index.html`: the website (sign-in screen, chat, study tools)
- `netlify/functions/chat.mjs`: checks the user is signed in, then calls the Anthropic API
- `netlify/functions/config.mjs`: gives the browser the public Supabase settings
- `supabase.sql`: database table for synced data
- `netlify.toml`: Netlify settings

## 1. Set up Supabase (sign-in and storage, free tier)
1. Create a project at https://supabase.com.
2. Open **SQL Editor**, paste the contents of `supabase.sql`, and click Run.
3. Open **Project Settings, API** and copy the **Project URL** and the **anon public** key.

## 2. Deploy on Netlify
1. Upload these files to a GitHub repository, keeping the folders.
2. In Netlify: **Add new site, Import an existing project**. Leave the build command empty. Publish directory: `public`.
3. Under **Site configuration, Environment variables**, add:
   - `ANTHROPIC_API_KEY` (from https://console.anthropic.com)
   - `SUPABASE_URL` and `SUPABASE_ANON_KEY` (from step 1.3)
   - optional `ALLOWED_EMAILS`: comma-separated emails if only certain people may use the site
   - optional `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`)
4. Deploy (or trigger a new deploy after adding the variables). Note your site address, for example `https://your-site.netlify.app`.

## 3. Turn on the sign-in methods
In Supabase open **Authentication**:
- **URL Configuration**: set Site URL to your Netlify address, and add it under Redirect URLs.
- **Providers, Email**: on by default. Under it you can require email confirmation. Supabase's built-in email sender has low hourly limits, so add your own SMTP provider before launching widely.
- **Providers, Google**:
  1. In https://console.cloud.google.com create a project, then **APIs and Services, OAuth consent screen**, then **Credentials, Create credentials, OAuth client ID, Web application**.
  2. Add the authorized redirect URI shown in Supabase's Google provider page (it looks like `https://YOUR-PROJECT.supabase.co/auth/v1/callback`).
  3. Paste the Client ID and Client secret into Supabase and enable the provider.

## Notes
- Every message uses your Anthropic credits. Set a monthly spend limit in the Anthropic console.
- Other providers (GitHub, Facebook, Apple) can be enabled in Supabase the same way; a matching button would need to be added to `index.html`.
- Local testing: `netlify dev` with a `.env` file containing the three variables. Never commit it.
