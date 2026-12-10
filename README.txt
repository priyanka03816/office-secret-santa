OFFICE SECRET SANTA - PERSONAL INVITATION LINK VERSION

WHAT IS INCLUDED
- Organiser login and private dashboard
- Up to 500 employees, one name per line
- Individual cannot-draw restrictions
- One-to-one draw (every person gives and receives exactly once)
- Personal invitation links and animated Christmas envelope reveal
- Organiser-only full match list

RUN ON YOUR OWN COMPUTER
1. Install Node.js version 20 or newer.
2. Open a terminal in this folder.
3. Set a private password and run:
   Windows PowerShell:
     $env:ADMIN_PASSWORD="replace-with-a-long-secret-password"
     npm start
   Mac/Linux:
     ADMIN_PASSWORD="replace-with-a-long-secret-password" npm start
4. Open http://localhost:3000 in Chrome.
5. Sign in, add names, set exclusions, generate the draw, copy invitation links.

IMPORTANT: localhost links ONLY work on your computer. DO NOT send them to employees.

TO SHARE ONLINE
Deploy this Node.js project to a hosting service that supports a persistent disk/volume.
Configure ADMIN_PASSWORD as a secret environment variable (12+ characters).
Configure DATA_FILE to a path on the persistent disk (for example /data/santa.json).
Use HTTPS and open the public URL to sign in. The invitation links will then use your public domain.
Do NOT use ephemeral hosting storage: restarting could lose all matches and invitations.
Do NOT commit the data file or your password to a public repository.
Send each invitation link privately, not in a group chat. Whoever has a link can open it.

SECURITY LIMITATIONS
This is a small-office starter application, not a security-audited production system.
The personal URL acts as a secret key, not as employee identity verification.
A forwarded/stolen link can reveal its recipient. No email verification is implemented.
Use a managed HTTPS service, protect backups, restrict administrator access, and test before a real event.
The in-memory admin login sessions reset when the server restarts.
