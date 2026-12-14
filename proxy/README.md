# Nourish scan server

A small Cloudflare Worker that sends meal photos to Claude (`claude-opus-5-5`) and returns
the analysis to the app. It exists so the Claude API key lives on Cloudflare as a secret and
is never in `index.html`, which anyone can read.

```
phone (index.html) ──photos + meal facts──▶ Worker /scan ──API key──▶ Claude
```

What it guards against:
- **The key leaking:** it's a Cloudflare secret, not in the code or the repo.
- **Strangers using it:** only the Nourish website (and the future iPhone app) may call it (CORS),
  and the instructions to Claude live on the server, so it only ever analyses food photos.
- **Runaway cost:** at most 6 scans a minute from one internet address, up to 3 photos of
  1.5 MB each per scan. Set a monthly spend limit in the Anthropic Console as the final backstop.

CORS stops other websites, not someone scripting requests by hand. Before the App Store
launch, add Apple App Attest or sign-in so only the real app can scan.

## One-time setup (about 15 minutes, no coding)

### 1. Make the Claude API key
1. Go to **platform.claude.com** and sign in (or sign up).
2. **Settings → Billing:** add credit (US$10 is plenty to start; one scan is about 5–10 cents).
3. **Settings → Limits:** set a monthly spend limit you're comfortable with.
4. **Settings → API keys → Create key.** Name it `nourish-scan`. Copy it.
   Paste it **only** into Cloudflare in step 3 below. Never into a chat, an email or the repo.

### 2. Put the worker on Cloudflare
1. Go to **dash.cloudflare.com** and sign up (the free plan is enough).
2. **Workers & Pages → Create → Import a repository.** Connect GitHub and pick
   `zulkharnain4510-nourish`.
3. Project name: **`nourish-scan`** (it must match `name` in `wrangler.toml`).
4. Open **Advanced settings** and set **Root directory** to **`proxy`**. Leave the build
   command empty and the deploy command as `npx wrangler deploy`.
5. **Create and deploy.** Wait for the build to go green.

### 3. Give the worker the key
1. Open the `nourish-scan` worker → **Settings → Variables and Secrets → Add**.
2. Type **Secret**, name **`ANTHROPIC_API_KEY`**, value: paste the key from step 1. **Deploy.**

### 4. Check it and connect the app
1. Open the worker's address, like `https://nourish-scan.<your-name>.workers.dev`.
   It should say `{"ok":true,"service":"nourish-scan"}`.
2. Put that address in `SCAN_API` near the top of the food scanner code in `index.html`
   (the address isn't secret), then re-embed `index.html` into `pages.html`.

From then on, every push to `main` redeploys the worker automatically, and the secret stays.

## Changing things
- **Model:** `MODEL` in `wrangler.toml` (`claude-sonnet-5-5` costs about half, slightly less accurate).
- **Allowed apps:** `ALLOWED_ORIGINS` in `wrangler.toml`.
- **Scan limit:** `[ratelimits.simple]` in `wrangler.toml` (period must be 10 or 60 seconds).
- **What Claude is asked:** `src/prompt.js`. Keep it in step with `scanPrompt()` in `index.html`.

## Testing on a computer
```
cd proxy && npm install
printf 'ANTHROPIC_API_KEY=sk-ant-...\nALLOWED_ORIGINS=http://localhost:8765\n' > .dev.vars   # git-ignored
npx wrangler dev
```
