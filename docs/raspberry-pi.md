# Real thing: Raspberry Pi and our own router

No internet needed at the show. **Not tested on the real Pi and router yet.** Try it at home first.

```
phones )))  router  --cable--  Raspberry Pi   pages, connection, OSC
                    --cable--  MacBook        Resolume, big screen in Chrome, sound
```

1. Connect the Pi and the MacBook to the router by cable.
2. Router, LuCI, DHCP static leases: give the Pi and the MacBook a fixed address. Reconnect both.
3. On the Pi, with internet: `git clone https://github.com/AtoZ-Coder/unity-play.git && cd unity-play && ./setup-pi.sh <MacBook address>`
4. Router, LuCI, System, Backup: download a backup. Then copy and run the script:
   `scp -O setup-router.sh root@<router>:/tmp/` and `ssh root@<router> sh /tmp/setup-router.sh <Pi address>`
5. MacBook: Resolume with OSC input on port 7000. Allow incoming connections if macOS asks.
6. MacBook, Chrome: `http://<Pi address>/demo/`, click "Spustiť hudbu". Numbers: `http://<Pi address>/admin`

The Pi starts the server by itself at power on. Somebody has to click the music button after each restart of the big screen, browsers do not allow sound without it.

## What a visitor does

1. Scans the first QR code and joins the Wi-Fi `unity`. No password.
2. The page should open by itself, like in a hotel. The phone decides: iPhones usually open it, some Androids show a notification to tap.
3. If nothing opens, scans the second QR code. An Android with mobile data on may try to open that over mobile data and fail. Then the notification is the way in.

Test step 2 and 3 with as many different phones as you find.

## If something is wrong

| Problem | Check |
|---|---|
| Server log | on the Pi: `journalctl -u unity -f` |
| /admin or the big screen says 403 or keeps connecting | the MacBook does not have the address in `server/.env`, `RESOLUME_HOST` |
| Sound works, no light | /admin says `live`? Resolume OSC input on, port 7000? |
| Remove the visitor Wi-Fi | on the router: `sh setup-router.sh undo` |
| New version | on the Pi: `git pull && (cd server && npm ci --omit=dev) && sudo systemctl restart unity` |
