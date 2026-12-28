# UNITY – demo na klauzúry

Živé: https://amatkk.github.io/festival-portfolio/unity/ (z portfólia: UNITY → „Spustiť demo“)

Pôvodne kópia priečinka `unity/` z repa `AmatKk/festival-portfolio`. Tu má navyše posúvanie gombíka, Resolume a chod bez internetu, takže zmeny rob odteraz tu.

1. Otvor stránku na počítači pri plátne a klikni **Spustiť hudbu** (prehliadač inak zvuk nepustí). Prepne sa na celú obrazovku.
2. Ľudia naskenujú QR kód. Na verejnom serveri im stačí hocijaká Wi-Fi alebo dáta, na našom serveri musia byť v jeho Wi-Fi.
3. Ťuknutie = krátky tón, držanie = ťahavý tón, posúvanie gombíka hore a dole = vyššie a nižšie. Jednoduchá hudba hrá aj vtedy, keď nie je pripojený nikto, a s ľuďmi pribúdajú vrstvy.

Skúška bez mobilu: klávesy **1–8** (ťuknúť alebo držať). Lokálne: `cd server && npm install && npm run fake`, potom `http://localhost:8090/demo/`.

| Súbor | Čo robí |
|---|---|
| `index.html`, `platno.js` | plátno: QR, počet ľudí, obraz v pixeloch, správy pre Resolume (`?live=1`) |
| `zvuk.js` | hudba a tóny; tu sa mení, od koľkých ľudí sa pridá ktorá vrstva |
| `m/` | mobil |
| `spojenie.js` | spojenie mobil ↔ plátno: z https cez verejný MQTT server (HiveMQ, záloha EMQX), z http cez náš `server/` |
| `stamp.mjs` | po zmene `.js` súborov spusti `node demo/stamp.mjs` |
| `qrcode.js` | qrcode-generator 2.0.4, Kazuhiko Arase, licencia MIT |
| `hudba/` | dočasná AI hudba, len na klauzúry |
| `font/` | Barlow, licencia OFL (`font/LICENSE`) |

Verejný server je len na skúšky: nemá záruku a kto pozná kód z QR, môže do miestnosti posielať. Neposiela sa nič osobné, len náhodné číslo telefónu a „stlačil / pustil“. Na ostrú inštaláciu je Raspberry Pi: `docs/raspberry-pi.md`.
