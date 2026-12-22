# Private repositories on the website

Sign in with GitHub, choose which repositories Fault Line may read, pick one, scan it. Public repositories and the
saved examples need no sign-in.

**The repository's history and source code are read into the server's memory during a scan and not stored.** The
result goes to your browser and nowhere else.

## How it is built

| Question | Answer |
|---|---|
| What kind of app? | A **GitHub App** with **Contents: read-only** (plus Metadata, which GitHub adds). No webhooks. |
| What can it see? | Only the repositories you select when you install it, and only ones you can see yourself. |
| Where is the sign-in kept? | In an AES-256-GCM encrypted cookie: `HttpOnly`, `Secure`, `SameSite=Lax`. Scripts on the page cannot read it. The server keeps no copy. |
| For how long? | At most 8 hours. GitHub's refresh token is deliberately thrown away. Signing out also revokes the token at GitHub. |
| Forged sign-in links? | The callback requires a random state sealed in your browser, and uses PKCE. |
| Other sites calling the scanner for you? | A signed-in scan needs a same-origin `POST`. |
| Public repositories while signed in? | Still read **without** your token. It is used only when GitHub will not show the repository anonymously. |
| Logs? | A signed-in scan sends the repository name in the request body, not the address. Errors are logged by kind and code location, never with tokens or content. A signed-out visit to a private repository's link does put the name in the address, where the host logs it, and finds nothing. |
| Caching? | Every response is `Cache-Control: no-store`. The page keeps results in memory only; signing out reloads it. |

Code: `api/_lib/`, `api/auth/`, `api/private-scan.js`, `api/repos.js`, `api/me.js`. Tests:
`scan/test/private.test.js` (run with `cd scan && npm test`).

Removing access: GitHub → Settings → Applications → uninstall the app, or revoke its authorization.

## Setting it up on a server

Until all four variables below exist, the site hides sign-in and behaves as a public-only site.

1. GitHub → Settings → Developer settings → GitHub Apps → **New GitHub App**
   - Homepage URL: the site's address
   - Callback URL: `<site>/api/auth/callback`
   - **Expire user authorization tokens**: ticked (a token that does not expire is refused)
   - Request user authorization (OAuth) during installation: unticked
   - Setup URL: `<site>/api/auth/login`, with **Redirect on update** ticked
   - Webhook → Active: unticked
   - Repository permissions → Contents: **Read-only**
   - Where can this GitHub App be installed: **Any account**
2. Copy the Client ID and generate a client secret.
3. Set on the server (Vercel: Project → Settings → Environment Variables), then redeploy:
   `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_SLUG` (the end of `github.com/apps/…`) and
   `SESSION_SECRET` (at least 32 random characters).

Never use a private repository as an example, test fixture or screenshot: the tests use an invented one.
