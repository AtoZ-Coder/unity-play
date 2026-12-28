# UNITY play: handoff for Maťo and his Claude

Summary of the planning and building Adam did with Claude on 28 Dec 2026. Read this first, then `README.md` (how to run it) and `docs/web-app-spec.md` (messages and rules). This repo is public: no keys, no private data.

## What we are building

A live demo of UNITY, our master's project (not the game engine), in the school projection room. People scan a QR code and press buttons on their phone. Each press starts a clip in Resolume: a line of light rises through 8 Astera tubes on the floor and continues into the virtual UNITY stage on the projector. The virtual stage is the portfolio site, `AmatKk/festival-portfolio`.

**The demo is now `demo/`**: Maťo's big screen and one-button phone page, connected to Resolume by Adam. The three-button page (`index.html`) with the Cloudflare relay still works, but is the older version. Change `demo/` here, the copy in the portfolio repo has none of this.

## Decisions, and why

| Decision | Why |
|---|---|
| Resolume makes all the light | Adam has everything pixel mapped there. Phones only start clips. |
| Phones use their own mobile data, one QR code | After joining our own Wi-Fi, iPhones and Androids decide themselves if a page opens. No router setting forces it. |
| Page on GitHub Pages | Free, no hosting to look after. |
| Relay on Cloudflare | Pages has no way to receive a press, and the MacBook is not reachable from outside. |
| Rules run on the MacBook, not on the phone | One phone must not flood Resolume or drown out the others. |
| A small program instead of a Resolume plugin | A Lumiverse sends only to an IP address, and we found no way for a plugin to change it. |
| Taps leave in half-second bundles | Protects the free daily limit of the relay. The first tap still goes at once. |
| Live demo: `demo/` over the public MQTT server | Good enough for a demo, no daily limit of ours. No guarantee. |
| Final version on site: Raspberry Pi and our own router | No internet needed. `docs/raspberry-pi.md`. |
| Resolume lights the tubes, `demo/` only sends notes | Same reason as the first row. |

## What works

- One real phone on mobile data, through the relay, to the MacBook. Round trip 144 to 187 ms, slow presses up to 363 ms. The limit we set: 95 % of presses reach the light in under 300 ms.
- The whole control path with the real Resolume: phone, relay, MacBook, OSC, clips start.
- 34 taps per second from one phone, all counted.
- 50 simulated phones on one computer: every message answered, Resolume gets at most 32 clip starts per second plus WAVE.
- Phones return by themselves after a server restart and keep their colour.

- `demo/` on Adam's Mac: phone, sound, clips and pixels with the real Resolume.
- 100 simulated phones on our own server, nothing dropped.

Not tested: many real phones at once, iPhone and Android side by side, tubes, the projection room, `demo/` online over the public server with real phones, the Raspberry Pi and the router.

## Who does what (proposal, talk to Adam)

**Maťo**
1. Design of `index.html`. The logic works, change the look first. Checklist: spec, section 7.
2. "Load demo" on the portfolio site: spec, section 3. `docs/portfolio-live-input.patch` is an older version, made for the portfolio repo. It colours the 13 LED trees from live data. Reuse the shader part. The connection and pixel layout changed since, the spec is right.

**Adam**: Resolume clips and mapping, tubes and Art-Net converter, relay account, MacBook server.

**Not built yet**: light recording and replay. The texts and the music in `demo/` are placeholders.

## Rules for working here

- Work on a branch. Every push to `main` goes live on the real page.
- Changed a message? Change the page, `server/`, `server/loadtest.mjs` and the spec together. An old page does not work with a new server.
- Before you push: `cd server && npm test`. For the page: `npm run fake`, then http://localhost:8090/demo/ and /admin. After a change in `demo/*.js`: `node demo/stamp.mjs`.
- Never commit `server/.env`. You do not need Adam's key, fake mode runs without it.
- `relay/` changes go online only when Adam runs `npm run deploy` there.

### Code style: ponytail

Adam wants the smallest code that fully works.

- First ask if it needs to exist. Nobody asked for it: leave it out and say so.
- Reuse what is here, then the platform, then an installed package. No new dependency for a few lines.
- No wrappers, options or "for later" code. Deleting beats adding.
- Fix a bug at its cause, once. Check everything that calls the code you change.
- New logic leaves one small test.
- Never cut: input checks, security, error handling, accessibility.
- A shortcut with a known limit gets a comment: `shortcut: <limit>, <when to upgrade>`.

## Questions for Maťo

1. Do you take the page and "Load demo", or only the page?
2. Is the demo view a camera in the UNITY courtyard, or a new simple scene with 8 columns?
3. Final button names in Slovak and English? Now: VLNA HORE / CHASE, BLESK / FLASH, VŠETCI / WAVE.
