# GearForge API Worker (not deployed)

A tiny Cloudflare Worker that keeps the Blizzard client secret on the server and hands the site only
the character profile + equipment it needs.

## Why a Worker
- Blizzard's client-credentials flow needs the client **secret**; anything shipped to the browser is public. The Worker holds it as an encrypted Worker secret.
- Free plan: 100,000 requests/day (https://developers.cloudflare.com/workers/platform/limits/). Responses are cached 10 minutes with the Cache API, and the OAuth token (valid ~24 h) is reused, so real traffic is a small fraction of that.
- CORS only answers the GitHub Pages origin (https://winecoolermike.github.io), so other websites can't use it from a browser.

## Deploy steps (Jeff, when ready — $0)
1. Create the Blizzard API client yourself at https://develop.battle.net/access/clients (sign in with your Battle.net account). Name it "GearForge", leave Redirect URL blank or put your Pages URL, tick nothing paid (there is nothing paid). Copy the **Client ID** and **Client Secret** somewhere private. Do not paste them into chat.
2. Install Node.js on your Mac (you already have it if you run Ollama tooling via npm), then in this folder:
   ```
   cd worker
   npx wrangler login            # opens Cloudflare in your browser; uses your existing Cloudflare account
   npx wrangler secret put BLIZZARD_CLIENT_ID      # paste the ID when asked
   npx wrangler secret put BLIZZARD_CLIENT_SECRET  # paste the secret when asked
   npx wrangler deploy
   ```
   Wrangler prints a URL like https://gearforge-api.<your-subdomain>.workers.dev
   (Alternative without a terminal: Cloudflare dashboard → Workers & Pages → Create → Worker → paste src/index.js → Settings → Variables and Secrets → add the two secrets as type **Secret** and ALLOWED_ORIGINS as text.)
3. Test: open https://gearforge-api.<subdomain>.workers.dev/api/character?region=us&slug=yourname-yoursurname
   (you must be level 10+ and have logged out once).
4. Put that Worker URL into site/js/config.js (WORKER_URL) and push the site.

## Local test (optional, still free)
```
cd worker
printf 'BLIZZARD_CLIENT_ID=...
BLIZZARD_CLIENT_SECRET=...
' > .dev.vars   # .dev.vars is git-ignored; never commit it
npx wrangler dev
```

## Notes
- Namespaces (profile-forever-{region} etc.) are not documented by Blizzard yet; they come from community probing (see ../RESEARCH.md). If Blizzard changes them, edit the NS() helper.
- Later routes planned: /api/ah (auction house via /data/wow/ruleset/{id}/auctions/...), item media.
