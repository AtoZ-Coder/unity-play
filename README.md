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
| `demo/` | Maťo's version: big screen with music, one-button phone page (tap, hold, scroll). See below |
| `server/` | runs on the MacBook or a Raspberry Pi: game rules, OSC, Art-Net, statistics, logs |
| `relay/` | runs on Cloudflare: passes messages between phones and the MacBook |
| `CLAUDE.md` | background, decisions and who does what. Start here |
| `docs/web-app-spec.md` | messages and rules, read this before you change anything |

## Try it at home

Needs Node.js 22.9 or newer. No Resolume, no tubes.

```
cd server
npm install
npm run fake
```

Buttons: http://localhost:8090/ Statistics: http://localhost:8090/admin

## With Resolume

1. Resolume, Preferences, OSC: turn on OSC input, port 7000.
2. Clips: layers 1 to 8, clip 1 = CHASE, clip 2 = FLASH. Layer 9, clip 1 = WAVE. Layer 11, clip 1 = AUTO.
3. Resolume, Lumiverse for the virtual stage: see "Resolume on the strips" below.
4. `npm start`, open /admin, press TEST FLASH, then LIVE. The show starts paused.

Art-Net OFF in the terminal: Resolume holds port 6454. Turn off Art-Net input in Resolume. If it stays off, run the server on another computer and set `RESOLUME_HOST` in `server/.env`. Art-Net ON but no universe on /admin: check the target IP.

For a show use `npm run show`. It starts again after a crash. Set `SHOW_CODE` in `server/.env` first, so the QR code stays the same.

## The demo with music (`demo/`)

| Finger | Sound | Resolume, tube N = layer N |
|---|---|---|
| tap | short note | clip 1, CHASE |
| hold | long note | clip 3, HOLD, 250 ms later. Loops until the last finger is up, then the layer is cleared |
| scroll up or down | 7 steps, always in tune | layer dashboard, link 1, from 0 to 1, middle 0.5. Link it to anything. Let go: the ring, the branch and the knob glide back to the middle in about 1.5 s |
| music starts and every loop | | composition tempo 100 BPM and resync, so clips in BPM sync stay in time |

Make CHASE 250 ms long: the picture waits that long for the light to cross the tube. The first music start sets the show LIVE. After that, PAUSE on /admin wins.

### 30 strips on the screen, 8 tubes in Resolume

Every press gets a random free strip, so 30 people can play at once, each on their own. With more people than strips they share. Each tube has the 3 or 4 strips above it, left to right. A press on any of them is a note on that tube:

| Tube | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Strips | 1-4 | 5-8 | 9-12 | 13-15 | 16-19 | 20-23 | 24-27 | 28-30 |

 The phone shows the same scene, dark, and lights only the strip it plays.

### Resolume on the strips

Each of the 30 strips has 16 RGB pixels of its own, 1440 channels in 3 universes. The strip, its glow and its sparks take the colour you send, pixel by pixel. Black is transparent: about a second later the strip has its own colours again.

1. Fixture: 16 pixels in a line, RGB, 48 channels. Pixel 1 is at the stage, pixel 16 at the tip.
2. Three Lumiverses, 10 fixtures in each, from left to right. Start channels in each: 1, 49, 97, 145, 193, 241, 289, 337, 385, 433.

   | Subnet 0 | Strips |
   |---|---|
   | Universe 0 | 1 to 10 |
   | Universe 1 | 11 to 20 |
   | Universe 2 | 21 to 30 |

3. Target of all three: the computer with `server/` (127.0.0.1 on the same Mac).
4. In the composition put the strips above their tubes, table above. A line moving up then leaves the tube and goes on in the strips.

With the music on, light on the strips also plays: the strips above one tube share its instrument, a line moving up plays higher notes, brighter is louder. Light that stands still fades out after 4 seconds and plays again when it moves. These notes never go back to Resolume.

/admin shows Art-Net frames per second. The page draws a tap by itself too, so leave the strip part of CHASE and HOLD black, or a tap shows and plays twice.

Same code, two ways to run it:

| | Live demo, public server | Real thing, no internet |
|---|---|---|
| Phones | own mobile data | our Wi-Fi |
| Big screen, in Chrome | https://atoz-coder.github.io/unity-play/demo/?live=1, allow local network access if Chrome asks | http://localhost:8090/demo/ or the address of the Pi |
| Between them | public MQTT server | `server/` |
| Lights | `npm start` on the same MacBook | `server/` |

Raspberry Pi and router: `docs/raspberry-pi.md`. After a change in `demo/*.js` run `node demo/stamp.mjs`.

## Put the relay online

Needs a free Cloudflare account. On the MacBook, once:

```
./setup-relay.sh
```

It logs you in, uploads the relay, makes a secret key and writes `server/.env`. Then put the address it prints into `RELAY` at the top of the script in `index.html`, with `wss://` instead of `https://`, and push.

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
