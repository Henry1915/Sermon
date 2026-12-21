# Sermon Prep Companion

A website where signed-in preachers study Scripture and prepare sermons with AI. Sign in with Google or email; saved sermons, notes, and reading plans sync across devices.

## Files

- `public/index.html`: the website (sign-in screen, chat, study tools)
- `api/chat.mjs`: Vercel serverless function that verifies the user and calls OpenRouter
- `api/config.mjs`: Vercel serverless function that gives the browser the public Supabase settings
- `supabase.sql`: database table for synced data
- `vercel.json`: security headers and Vercel settings
- `public/manifest.webmanifest`, `public/sw.js`, and `public/icon.svg`: installable PWA metadata, offline shell, and app icon

## 1. Set up Supabase

1. Create a project at <https://supabase.com>.
2. Open **SQL Editor**, paste the contents of `supabase.sql`, and click **Run**.
3. Open **Project Settings → API** and copy the **Project URL** and **anon public** key.

## 2. Deploy on Vercel

1. Push this folder to a GitHub repository, keeping `public/`, `api/`, `supabase.sql`, and `vercel.json` at the repository root.
2. In Vercel, choose **Add New → Project**, import the repository, and leave the framework preset as **Other**.
3. Leave the build command empty. Set the output directory to `public` only if Vercel asks for one; this project has no build step.
4. Under **Project Settings → Environment Variables**, add:
   - `OPENROUTER_API_KEY` — from <https://openrouter.ai/keys>
   - `SUPABASE_URL` — the Supabase Project URL
   - `SUPABASE_ANON_KEY` — the Supabase anon public key
   - `ALLOWED_EMAILS` — optional comma-separated emails if access should be restricted
   - `OPENROUTER_MODEL` — optional; defaults to `liquid/lfm-3-1.7b:free`
5. Deploy, then copy the Vercel deployment URL.

The OpenRouter key is used only by the serverless function and is never sent to the browser. Every chat request also verifies the Supabase access token before calling OpenRouter. The default is a smaller free model chosen for responsiveness; OpenRouter rate limits and model availability still apply. Set `OPENROUTER_MODEL` to use another supported model.

## 3. Configure Supabase authentication

In Supabase, open **Authentication → URL Configuration**:

- Set **Site URL** to the Vercel deployment or custom-domain URL.
- Add the same URL under **Redirect URLs**.

For Google sign-in, create a Google OAuth web application and add the callback URL shown in Supabase's Google provider settings (it looks like `https://YOUR-PROJECT.supabase.co/auth/v1/callback`). Then paste the Google client ID and secret into Supabase and enable the provider.

Email sign-in and password reset use Supabase's configured email provider. Add custom SMTP before launching to a larger audience.

## Local testing

Serve the `public` folder with a local static server and provide the API routes through Vercel's local development command. Keep secrets in a local `.env` file and never commit it.

## Install as a web app

Open the deployed site in a supported browser and use the browser's **Install app** or **Add to Home Screen** action. The app shell can open offline, but authentication, synced data, and AI sermon generation require an internet connection.
