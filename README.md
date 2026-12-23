# Love site template

A private, passcode-locked website for two people: a hero with your day count, a film strip, a scrapbook you page through, two photos tied together with string, sticky notes, and a "Hold my hand" button.

It comes blank. Names, dates, photos and notes are placeholders until you change them at `/admin`. Your own content is kept in `data/`, which git ignores, so it never ends up in your repo.

- **Frontend:** React + Vite (`src/`). Lock screen, photo wall with flip cards, the "Tied together" string, notes, and "Hold my hand".
- **Backend:** Express + Node's built-in SQLite (`server/`). The passcode login, the admin API, and uploaded photos (served only to logged-in visitors).

## Run it locally

Needs Node 22.13 or newer.

```
npm install
cp .env.example .env     # then fill in every value
npm run dev              # http://localhost:3000
```

- `/` is the page you share. It asks for `VIEW_PASSCODE`.
- `/admin` is for you. It asks for `ADMIN_PASSWORD`. From there you can upload photos, write captions, edit the sticky notes, and set the names, the start date and the accent colour.

The words on the lock screen are in `src/Lock.jsx`. The headings are in `src/LovePage.jsx`.

To start over, delete the `data/` folder.

## Textures

The paper textures in `public/textures/` come from [ambientCG](https://ambientcg.com) under CC0 1.0 (free for any use, no attribution required): `paper.jpg` is Paper001 and `kraft-board.jpg` is Paper006, recompressed.

## Tests

```
npm test
```

These cover the passcode and admin login, rejection of forged cookies, upload checks by file content, photos staying private, the login rate limit, and the string physics.

## Deploy

1. `npm run build`, then `npm start` (serves `dist/` and the API on `PORT`).
2. Use a host that runs Node with a **persistent disk**, such as Railway (volume), Render (disk) or Fly.io (volume). Point `DATA_DIR` at the mounted disk. Without one, every redeploy wipes the photos and the database.
3. Set `VIEW_PASSCODE`, `ADMIN_PASSWORD` and `SESSION_SECRET` in the host's environment settings. Don't upload `.env`.
4. Serve it over HTTPS only. All three hosts do this by default. Login cookies are marked `Secure` in production.

Back up `DATA_DIR`: it holds every photo.

### Fly.io, step by step

Fly deploys from this folder, not from GitHub. `Dockerfile` and `fly.toml` are ready. `.dockerignore` lists the only files that get uploaded, so `.env` and `data/` stay on this computer.

1. Install the `fly` command, open a new terminal in this folder and run `fly auth signup`.
2. Pick a site name (it becomes `https://<name>.fly.dev`), put it on the `app` line of `fly.toml`, then run `fly apps create <name>`.
3. Set the three secrets. This reads them from a file, so they don't end up in the terminal history:

   ```
   Get-Content .env | Select-String '^(VIEW_PASSCODE|ADMIN_PASSWORD|SESSION_SECRET)=' | ForEach-Object Line | fly secrets import --stage
   ```

4. Run `fly deploy --ha=false`. One machine only: the photos live on one disk, and a second machine would have its own empty one.
5. Copy your local content to it, once: `node --env-file=.env scripts/push-to-site.mjs https://<name>.fly.dev`

After changing the code, run `fly deploy --ha=false` again. The photos and notes stay.

### Railway, step by step

1. Push this folder to a **private** GitHub repo. `.gitignore` keeps `.env` and `data/` (the photos) out of it.
2. On railway.com: New Project, then Deploy from GitHub repo, then pick the repo. Railway reads `package.json`: it runs `npm run build` to build and `npm start` to start, on Node 22.13 or newer (`engines`).
3. In the service, open Settings and add a **Volume** mounted at `/data`.
4. Open Variables and add `DATA_DIR=/data`, `VIEW_PASSCODE`, `ADMIN_PASSWORD` and `SESSION_SECRET`. Generate the secret with the command in `.env.example`.
5. Open Settings, then Networking, then Generate Domain. That URL is the site.
6. Copy your local photos, captions, notes and settings to it, once:

   ```
   node --env-file=.env scripts/push-to-site.mjs https://your-site.up.railway.app
   ```

   It logs in with the `ADMIN_PASSWORD` from your local `.env`, so set the same value on Railway (or edit `.env` first). It stops without changing anything if the site already has photos.

Anyone with `ADMIN_PASSWORD` can add, edit and delete photos and notes at `/admin`.
