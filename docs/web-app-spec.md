# UNITY web app: spec for Maťo

28 Dec 2026, version 2.5. Written for you and for any AI tool you build with. Give it the whole file.
A basic version of the button page, server and relay is in the repo and works locally. Design and polish are yours. Change what does not fit, but tell Adam before you change section 4, his server depends on it.

## 1. What the demo is

People in the projection room scan a QR code. A web page with buttons opens on their phone, over their own mobile data. They press buttons. Each press plays a clip in Resolume. A line of light rises through 8 Astera tubes on the floor and continues into the UNITY scene on the projector.

You build two things:

| | Part A: button page | Part B: demo mode |
|---|---|---|
| Runs on | phones | the portfolio site, in Chrome on Adam's MacBook |
| Repo | `AtoZ-Coder/unity-play` | `AmatKk/festival-portfolio` |
| Lives on | GitHub Pages of the new repo | GitHub Pages, the existing site |
| Goal | works on any phone | looks great on the projector |

Adam builds the relay and the server between them (section 5).

## 2. Part A: button page

### Must do
1. Open and be ready to press in under 2 seconds.
2. Show the person's colour and number, large. It matches their light on the stage.
3. Three buttons: CHASE, FLASH, WAVE. The server sends the list, do not hard-code it.
4. React on touch at once, before the server answers: colour change plus a small animation.
5. Allow fast tapping and several fingers.
6. Reconnect by itself. Never ask for a reload.
7. Show one clear status: connecting, live, paused, lost connection.
8. Slovak and English, chosen from the phone's language.

### Rules
The app has its own repo: `https://github.com/AtoZ-Coder/unity-play`.

```
unity-play/
  index.html      button page, this is what GitHub Pages shows
  relay/          Cloudflare relay
  server/         UNITY server for the MacBook, with a fake mode for home
  docs/           web app spec
  README.md       how to start each part
```

Address: `https://atoz-coder.github.io/unity-play/?s=<show code>`. Use only relative paths, the page sits in a subfolder of the domain.

Do not copy code from the portfolio into this repo.

Do:
- one HTML file with CSS and JS inside, under 50 KB
- no framework. If you want one, compile it to old-browser JavaScript (ES2015).
- system fonts
- `pointerdown` for presses, `touchstart` and `mousedown` as fallback, never `click` alone. It waits for the finger to lift.
- `touch-action: manipulation` and `user-select: none` on buttons, against zoom and text selection
- `100%` height with a `100dvh` upgrade, plus `env(safe-area-inset-bottom)`
- buttons at least 64 px high, text and icon, not colour alone
- all three buttons visible without scrolling on 320 x 450 px

Do not:
- load anything from the portfolio site. People on a weak signal wait for it.
- load outside fonts, libraries or analytics
- depend on cookies or `localStorage`. Use them inside `try/catch`.
- use `alert`, new windows, install banners, permission questions
- put any secret key in the repo. It is public.

Optional extras, each inside a check if the phone supports it: keep the screen on.

Keep all addresses in one place at the top of the file. The same page also runs from Adam's MacBook for the spare tablet:

```js
const RELAY = location.hostname.endsWith('github.io') ? 'wss://<relay address>' : 'ws://' + location.host;
```

No relay address yet: preview, the buttons react and nothing is sent.

JavaScript off or no show code: show one sentence, "Scan the QR code again" or "Play on the tablet".

### Screen states

| State | Shows |
|---|---|
| connecting | logo, "Connecting" |
| live | colour, number, buttons, player count |
| paused | "Wait for the start", buttons dimmed |
| lost | "Connecting again", buttons stay visible |

## 3. Part B: "Load demo" on the portfolio site

Repo: `AmatKk/festival-portfolio`. Work on a branch, not on `main`.

### The button
- Place: UNITY project, next to "About the project". Label: "Load demo" / "Spustiť demo".
- Visitor at home: plays a recorded show in the 3D scene. No network connection.
- Adam's MacBook, address with `?live=1`: connects to the UNITY server.

Connect only after the click, never on page load. Chrome shows a permission question at this moment, and visitors must never see it.

### Demo mode
- full screen, started by the same click
- hide menu, arrows, map, cursor
- slow camera or a fixed view with 8 clear columns of light, bottom to top. The current UNITY view is too busy for a projector: people, cables and fountain cover the light.
- corner: one large QR code with the show code from the server, player count
- Esc leaves demo mode
- 60 fps on the MacBook, in the projector's resolution
- no automatic quality change during the show

The columns start at the bottom edge of the picture. The real tubes lie on the floor below the screen, so the light looks continuous.

### Light data
WebSocket `ws://localhost:8090/pixels`:

- text message: JSON, for example `{"t":"state","state":"live","players":12,"url":"<address for the QR code>"}`
- binary message: 4 bytes frame number (unsigned, little endian), then 1440 bytes of colour

Colour order: strip 1 pixel 1 R G B, strip 1 pixel 2 R G B, up to strip 30 pixel 16. Pixel 1 is at the bottom. On Art-Net: 3 universes, 10 strips each.

```js
// v = strip 0..29, p = pixel 0..15, c = 0..2
const value = bytes[4 + (v * 16 + p) * 3 + c];
```

- up to 40 frames per second. Draw the newest, skip the rest.
- no data for 2 seconds: fade to the scene's own animation. Data back: fade in.
- once per second send `{"t":"drawn","seq":<last frame>,"fps":<number>}`
- reconnect every second while in demo mode

A first version of this input exists: `docs/portfolio-live-input.patch`, made for the portfolio repo. It uses an older layout and a different connection. Reuse the shader part, replace the data part.

The scene has 13 LED trees, the light data has 30 strips. Pick a strip for each tree. Your call.

### Recorded show
A file in the same format as the live data, 60 to 90 seconds, looped. Adam records it from Resolume. Until then use generated test data.

### Before you publish
Run `python tools/stamp_version.py`, as the README says. Test the site once without `?live=1` and check: no permission question, no errors.

## 4. Messages between page and server

This is the contract. All messages are JSON over WebSocket `<RELAY>/ws?s=<show code>`. Field `t` is the type. The relay passes them to the MacBook and back.

### Phone to server

| Message | When |
|---|---|
| `{"t":"join","v":1,"id":"k3f9","lang":"sk","w":390,"h":844}` | after connecting. `id` only if you have one from before. |
| `{"t":"press","n":17,"k":{"chase":3,"wave":1}}` | `k` = taps per button since the last message. `n` counts messages from 1. |
| `{"t":"ping","n":5}` | every 5 seconds |
| `{"t":"report","rtt50":18,"rtt95":60,"rttMax":210,"taps":420,"sent":140,"acked":140,"reconnects":0,"errors":[]}` | every 10 seconds |

Sending rule: the first tap of a button goes out at once. More taps are added up and go out together every half second, all buttons in one message. A phone sends about 2 messages per second while somebody taps, and no tap is lost. This protects the daily limit of the relay.

### Server to phone

| Message | Meaning |
|---|---|
| `{"t":"welcome","v":1,"id":"k3f9","slot":3,"color":"#EF9F27","buttons":[...],"state":"live","players":12}` | you are in, column 3 |
| `{"t":"ack","n":17,"r":{"chase":"played","wave":"wait"},"ms":1200}` | answer to press message 17. `ms` = time until WAVE is free |
| `{"t":"full"}` | 100 phones already play |
| `{"t":"rejoin"}` | server does not know you, for example after a restart. Send `join` again. |
| `{"t":"state","state":"paused","players":12}` | show state or player count changed |
| `{"t":"pong","n":5}` | answer to ping |

One entry in `buttons`:

```json
{"b":"chase","sk":"VLNA HORE","en":"CHASE","cool":250}
```

`cool` is the pause in milliseconds between triggers. Use it for the animation only. Count every tap.

Results in `ack`:

| `r` | Meaning | Page shows |
|---|---|---|
| `played` | clip started | full animation |
| `merged` | too fast, joined with the next trigger | small animation |
| `wait` | WAVE is cooling down | countdown on the button |
| `off` | show is paused | paused state |

States: `live`, `paused`, `auto`. In `auto` the show runs without phones, show it as paused.

### Connection rules
- Lost connection: retry after 0.3, 0.6, 1.2, 2.5, then every 5 seconds. Add up to 0.3 seconds of random delay, so 30 phones do not return in the same moment.
- Page visible again after the phone was locked: reconnect at once.
- Keep `id` in memory, and in `localStorage` if it works. Same `id` returns the same colour.
- MacBook not connected to the relay: the relay sends `state` = `paused`. Show it as paused, not as an error.
- Never store presses while offline. Drop them.

### Demo with music (`demo/`)

Separate messages, same server. Phone and big screen: table at the top of `demo/m/mobil.js`. `v` is the position of the button, -3 to 3. Transport: public MQTT from https, `/room?r=m` (phone) and `/room?r=p` (screen) from http.

Big screen to server, `/screen`:

| Message | Server does |
|---|---|
| `{"t":"ton","trubica":3,"on":true,"v":0}` | CHASE on layer 3, HOLD after 250 ms. `on:false` clears HOLD when nobody else holds |
| `{"t":"v","trubica":3,"v":2}` | layer 3 dashboard link 1 = (v + 3) / 6 |
| `{"t":"hudba","bpm":100}` | tempo and resync |
| `{"t":"stav","ludia":12,"hra":true}` | numbers for /admin, first `hra:true` sets LIVE |

Back to the big screen: the same binary light data as `/pixels` (section 3), up to 40 times per second.

`/screen`, `/room?r=p`, `/admin` and `/pixels` are open only to the server's own computer and to `RESOLUME_HOST`.

## 5. Backend

Adam's part. It is here so you know what stands behind the page, and so either of us is able to build it.

### Relay
Cloudflare Worker with one Durable Object per show code.

| Address | For |
|---|---|
| `/ws?s=` | phones |
| `/host` | the MacBook, with the secret key |

- Passes phone messages to the MacBook with a connection number, and answers back. No game rules, no storage.
- Accepts only the address of the button page as origin, messages under 1 KB, at most 100 phones.
- A code without a MacBook: answers `paused`. A new show gets a new code, so old links only wait.

### UNITY server
One Node.js program on the MacBook, port 8090.

| Address | For | Open to |
|---|---|---|
| `/`, `/ws` | the same `index.html` from the repo, same messages | spare tablet |
| `/pixels` | light data for demo mode | this MacBook only |
| `/admin` | statistics and show buttons | this MacBook only |
| `/site/` | local copy of the portfolio, plan B | this MacBook only |

It connects out to the relay and reconnects by itself. Answers to phones go out in one bundle every 100 ms, to save relay messages. The OSC trigger never waits for the bundle.

### What happens to a press
1. Check: known `id`, known button, valid JSON under 1 KB. Otherwise drop and count.
2. Log it with server time.
3. Show paused: answer `off`.
4. Column free, last trigger more than 250 ms ago: send OSC, answer `played`.
5. Column busy: remember one follow-up trigger, answer `merged`. Ten fast presses still give one follow-up.
6. WAVE: one timer for the whole room, 3 seconds. Answer `wait`.

The phone never sends an OSC address, only a button name. The server owns this table:

| Button | OSC to 127.0.0.1:7000, value 1 |
|---|---|
| `chase` | `/composition/layers/<slot>/clips/1/connect` |
| `flash` | `/composition/layers/<slot>/clips/2/connect` |
| `wave` | `/composition/layers/9/clips/1/connect` |

### Columns
- New phone gets the column with the fewest players, 1 to 8.
- No message for 15 seconds: player counts as gone. The `id` keeps its column for 10 minutes.
- Colours are fixed per column and match the clips in Resolume.

### Safety
- At most 10 messages per second per phone, the rest is dropped and counted.
- At most 100 phones, then a friendly "full" message.
- `/pixels` accepts only the portfolio address and localhost as origin.
- The program restarts by itself after a crash.

### Logs
Joins, presses, triggers, errors and one line of statistics per second, in files. No names, no IP addresses.

## 6. Work without Adam's hardware

The real server has a fake mode. It needs no Resolume and no tubes:

```
cd server
npm install
npm run fake
```

- `http://localhost:8090/` is your page. Edit `index.html`, reload.
- `http://localhost:8090/admin` has LIVE, PAUSE PHONES and the numbers.
- `ws://localhost:8090/pixels` sends a moving line of light for demo mode.
- On your phone: open `http://<address of your computer>:8090/` in the same Wi-Fi.

## 7. Done when

Part A
- [ ] first press possible in under 2 seconds on a 6 year old phone
- [ ] 15 taps per second for 1 minute: no freeze, no zoom, about 2 messages per second, tap count correct
- [ ] two fingers on two buttons work
- [ ] opens from the camera app on mobile data with weak signal
- [ ] works when opened inside Instagram or Messenger
- [ ] missing show code: clear message
- [ ] works in a private window
- [ ] mobile data off for 10 seconds, then on: same colour, no reload
- [ ] phone locked for 1 minute: ready again in 2 seconds
- [ ] server restart: page returns by itself
- [ ] tested: iPhone Safari and Chrome, Samsung Internet, Android Chrome and Firefox, one old phone
- [ ] under 50 KB, no request except the relay
- [ ] no secret key in the repo, also not in old commits
- [ ] runs from the MacBook on the spare tablet without internet

Part B
- [ ] site without `?live=1`: no permission question, no errors
- [ ] "Load demo" plays the recorded show for visitors
- [ ] `?live=1` plus one click: full screen, light follows the data
- [ ] server stopped: scene goes on, returns to live by itself
- [ ] 60 fps for 30 minutes on the MacBook
- [ ] QR code readable from the last row
