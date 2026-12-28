# unity-play

Phones play light. People scan a QR code, press buttons on a web page, and each press starts a clip in Resolume. Part of UNITY, a master's project at FTF VŠMU. Not related to the Unity game engine.

```
phone -> relay (Cloudflare) -> server (MacBook) -> OSC -> Resolume -> tubes
                                     ^                       |
      portfolio site, demo mode <----+-------- Art-Net ------+
```

| Folder | What |
|---|---|
| `index.html` | button page, shown by GitHub Pages. Without a relay address it runs as a preview |
| `server/` | runs on the MacBook: game rules, OSC, Art-Net, statistics, logs |
| `relay/` | runs on Cloudflare: passes messages between phones and the MacBook |
| `docs/web-app-spec.md` | messages and rules, read this before you change anything |

## Try it at home

Needs Node.js 22.9 or newer. No Resolume, no tubes.

```
cd server
npm install
npm run fake
```

Buttons: http://localhost:8080/ Statistics: http://localhost:8080/admin

## With Resolume

1. Resolume, Preferences, OSC: turn on OSC input, port 7000.
2. Clips: layers 1 to 8, clip 1 = CHASE, clip 2 = FLASH. Layer 9, clip 1 = WAVE. Layer 11, clip 1 = AUTO.
3. Resolume, Lumiverse for the virtual stage: target IP 127.0.0.1, Subnet 0, Universe 0. 8 columns x 16 px RGB = 384 channels.
4. `npm start`, open /admin, press TEST FLASH, then LIVE. The show starts paused.

Art-Net OFF in the terminal: Resolume holds port 6454. Turn off Art-Net input in Resolume. If it stays off, run the server on another computer and set `RESOLUME_HOST` in `server/.env`. Art-Net ON but no universe on /admin: check the target IP.

For a show use `npm run show`. It starts again after a crash. Set `SHOW_CODE` in `server/.env` first, so the QR code stays the same.

## Put the relay online

Needs a free Cloudflare account.

```
cd relay
npm install
npx wrangler login
npm run deploy
npm run key
```

`npm run key` asks for a secret. Use a long random one, for example from `openssl rand -hex 32`. Then:

1. Copy `server/.env.example` to `server/.env`, fill in `RELAY_URL` (starts with `wss://`), `RELAY_KEY` and `SHOW_CODE`.
2. Put the same `wss://` address into `RELAY` at the top of the script in `index.html`.
3. GitHub: Settings, Pages, Deploy from a branch, `main`, `/ (root)`.

This repo is public. The key belongs only in `server/.env` and in Cloudflare.

## Tests

```
cd server
npm test                        # game rules
npm run loadtest -- 50 15 20    # 50 phones, 15 taps per second, 20 seconds, server has to run
```

## Not built yet

- light recording, REPLAY and `summary.md`
- local copy of the portfolio under `/site/`
- demo mode on the portfolio site (in its own repo)
- final design of the button page
