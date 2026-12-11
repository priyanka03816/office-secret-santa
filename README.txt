MAGICAL SECRET SANTA - FREE GITHUB PAGES + SUPABASE VERSION

1. Open config.js in Notepad.
2. Replace PASTE_YOUR_SUPABASE_PROJECT_URL_HERE with your Supabase Project URL, ending .supabase.co (no /rest/v1/).
3. Replace PASTE_YOUR_SB_PUBLISHABLE_KEY_HERE with your sb_publishable_ key. NEVER use sb_secret_ or database password.
4. Save config.js. Upload index.html, app.js, and config.js to the ROOT of your GitHub repository, replacing any files with the same name. The old server.js and package.json are not used by GitHub Pages.
5. GitHub Pages on GitHub Free needs a PUBLIC repository. Never commit employee names, tokens, passwords, service-role keys or matches. GitHub Settings > Pages > Deploy from branch > main > /(root) > Save.
6. Open the published website and sign in with the organiser email/password you created in Supabase Authentication.
7. Add names only once. SAVE ALL generated employee links immediately; the backend returns them only once. If links are lost, this starter version cannot recover them.
8. Set restrictions for each employee, generate draw, then privately send each person their own link.

IMPORTANT LIMITATIONS
- This is a starter, not a security-audited production system.
- Anyone with a forwarded invitation URL can reveal that employee's recipient.
- Existing employee list cannot be replaced in this version.
- Organiser login session is held in memory and expires; sign in again when needed.
- Public GitHub Pages exposes website source, including the publishable key (which is designed to be public).
- Keep the database RLS and revoked grants as configured; do not add public read policies.
- Test with fictional names first, but note this starter cannot remove the test list. For real deployment use a fresh Supabase project or extend the backend with a safe organiser-only reset.
- Supabase free tier has usage and inactivity limitations.
