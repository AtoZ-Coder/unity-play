// PLÁTNO: QR kód, hudba, obraz v pixeloch a správy pre Adamov server, ktorý spúšťa klipy v Resolume.
// Zo servera (http://…/demo/) sa pripojí sám. Z GitHub Pages treba ?live=1 a server na tomto istom počítači.
// Skúška bez mobilu: klávesy 1–8 hrajú na trubiciach (ťuknúť alebo držať).
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search);
  const MIESTNE = location.protocol === 'http:', LIVE = MIESTNE || Q.get('live') === '1', TRUBIC = 8, MAX_LUDI = 100;
  // Na plátne je 30 pásov, v Resolume 8 trubíc: nad každou trubicou sú 3 alebo 4 pásy, zľava doprava.
  const { PASOV, N, HORE, usek } = window.UNITY_SCENA, PASY = Array.from({ length: PASOV }, (_, i) => i), trubicaPasu = (p) => Math.floor(p * TRUBIC / PASOV);
  let jazyk = Q.get('lang'); try { jazyk = jazyk || localStorage.getItem('festival-lang'); } catch { /* ide aj bez */ }
  const SK = jazyk ? jazyk === 'sk' : /^(sk|cs)/i.test(navigator.language || '');
  const T = SK
    ? { spust: 'Spustiť hudbu', nacitavam: 'Načítavam hudbu', znova: 'Hudba sa nenačítala, skúsiť znova', vyzva: 'Naskenuj a hraj', wifi: 'Pripoj sa na Wi-Fi ', spat: 'Späť na portfólio', ludi: (n) => (n === 1 ? 'človek hrá s nami' : n > 1 && n < 5 ? 'ľudia hrajú s nami' : 'ľudí hrá s nami'), bez: 'Spájam sa s mobilmi', blok: 'Mobily sa nedajú pripojiť. Táto Wi-Fi ich asi blokuje, skús na tomto počítači internet z mobilu.' }
    : { spust: 'Start the music', nacitavam: 'Loading the music', znova: 'The music did not load, try again', vyzva: 'Scan and play', wifi: 'Join the Wi-Fi ', spat: 'Back to the portfolio', ludi: (n) => (n === 1 ? 'person is playing' : 'people are playing'), bez: 'Connecting to phones', blok: 'Phones cannot connect. This Wi-Fi probably blocks them, try mobile data on this computer.' };
  document.documentElement.lang = SK ? 'sk' : 'en';
  $('spust').textContent = T.spust; $('vyzva').textContent = T.vyzva; $('spat').textContent = T.spat; $('kolko').textContent = T.bez;

  // ---------- Server s Resolume ----------
  //   { t:"ton", trubica:1..8, on:true|false, v:-3..3 }   začiatok a koniec tónu
  //   { t:"v", trubica, v }                               gombík sa posunul počas držania, alebo sa po pustení vracia do stredu
  //   { t:"hudba", bpm }                                  začiatok každého kola hudby
  //   { t:"stav", ludia, hra }                            počet ľudí a či hrá hudba
  // Späť chodia pixely z Resolume, 1444 bajtov: 4 bajty číslo snímky, potom 30 pásov × 16 pixelov × R G B, pixel 1 = pri pódiu.
  const BODOV = 16; let svetlo = null, pixely = null, pixelyCas = -1e9;
  const svetlu = (m) => { if (svetlo && svetlo.readyState === 1) svetlo.send(JSON.stringify(m)); };
  const posliStav = () => svetlu({ t: 'stav', ludia: ludia.size, hra: !!zvuk });
  if (LIVE) (function pripoj() { svetlo = new WebSocket(`ws://${MIESTNE ? location.host : 'localhost:8090'}/screen`); svetlo.binaryType = 'arraybuffer'; svetlo.onopen = posliStav; svetlo.onmessage = ({ data }) => { if (data.byteLength === 4 + PASOV * BODOV * 3) { pixely = new Uint8Array(data, 4); pixelyCas = performance.now(); hrajPixely(); } }; svetlo.onclose = () => { svetlo = null; setTimeout(pripoj, 1000); }; })();

  // ---------- Ľudia a tóny ----------
  const ludia = new Map(); // id -> { pas (posledný), videny, ton }
  const tony = [];         // { pas, trubica, v, od, do (null = drží), zvuk, obnovene }
  const kolky = Array(TRUBIC).fill(0), vratit = Array(TRUBIC).fill(false); // vratit = ovládač v Resolume ešte nie je v strede
  let zvuk = null, spojene = false;
  const teraz = () => performance.now();
  // Každé stlačenie dostane náhodný voľný pás. iba = len pásy nad touto trubicou (klávesy).
  function vyberPas(nie, iba) {
    const kedy = Array(PASOV).fill(0);
    for (const t of tony) if (t.do === null) kedy[t.pas] = Infinity; else if (teraz() - t.do < HORE + VSTUP) kedy[t.pas] = Math.max(kedy[t.pas], t.do);
    return window.UNITY_SCENA.volnyPas(kedy, nie, iba === undefined ? PASY : PASY.filter((p) => trubicaPasu(p) === iba));
  }
  function zahraj(pas, v = 0) {
    const trubica = trubicaPasu(pas), naraz = tony.filter((x) => x.do === null).length + 1;
    const t = { pas, trubica, v, od: teraz(), do: null, obnovene: teraz(), zvuk: zvuk ? zvuk.ton(trubica, kolky[trubica]++, naraz, v) : null };
    if (v) vratit[trubica] = true;
    prefarbi(pas, true);
    svetlu({ t: 'ton', trubica: trubica + 1, on: true, v });
    tony.push(t); if (tony.length > 400) tony.splice(0, tony.length - 400);
    return t;
  }
  function pusti(t) { if (!t || t.do !== null) return; t.do = teraz(); if (t.zvuk) t.zvuk.pusti(); svetlu({ t: 'ton', trubica: t.trubica + 1, on: false }); }
  function posun(t, v) { t.v = v; vratit[t.trubica] = true; if (t.zvuk) t.zvuk.posun(v); svetlu({ t: 'v', trubica: t.trubica + 1, v }); }

  // ---------- Svetlo z Resolume hrá: trubica = nástroj spoločný pre pásy nad ňou, výška svetla = výška tónu, jas = hlasitosť ----------
  // Ide len do zvuku, nikdy nie späť do Resolume, inak by sa spúšťali navzájom dokola.
  const pasyNad = Array.from({ length: TRUBIC }, (_, tr) => PASY.filter((p) => trubicaPasu(p) === tr));
  const svetla = Array.from({ length: TRUBIC }, () => ({ svieti: false, v: 0, ton: null, od: -1e9, zmena: 0 }));
  function ticho(s) { if (s.ton) s.ton.pusti(); s.ton = null; }
  function hrajPixely() {
    if (!zvuk) return;
    svetla.forEach((s, i) => {
      let jas = 0, vaha = 0, sucet = 0;
      for (let p = 0; p < BODOV; p++) { const x = Math.max(...pasyNad[i].map((pas) => { const k = (pas * BODOV + p) * 3; return Math.max(pixely[k], pixely[k + 1], pixely[k + 2]); })) / 255; jas = Math.max(jas, x); vaha += x * x; sucet += x * x * p; }
      if (jas < (s.svieti ? .1 : .2)) { s.svieti = false; return ticho(s); }
      const presne = sucet / vaha / (BODOV - 1) * 6 - 3, novy = !s.svieti && teraz() - s.od > 120; // stred svetla, -3 až 3; stroboskop najviac 8 tónov za sekundu
      const posunute = s.svieti && Math.abs(presne - s.v) > .6; // rezerva, aby tón na hranici neskákal
      if (novy || posunute) {
        s.v = Math.round(presne); s.zmena = teraz();
        if (s.ton) s.ton.posun(s.v);
        else { s.od = teraz(); s.svieti = true; s.ton = zvuk.ton(i, 0, svetla.filter((x) => x.ton).length + 1, s.v, .35 + .65 * jas); }
      } else if (teraz() - s.zmena > 4000) ticho(s); // stojace svetlo dohrá, znova sa ozve pri pohybe
    });
  }

  function pocet() {
    $('n').textContent = ludia.size; $('kolko').textContent = spojene ? T.ludi(ludia.size) : T.bez;
    if (zvuk) zvuk.pocet(ludia.size);
    posliStav();
  }
  function sprava(m) { // z mobilu, cudzí vstup: všetko sa kontroluje
    if (typeof m.id !== 'string' || !/^[a-z0-9]{8,24}$/i.test(m.id)) return;
    let c = ludia.get(m.id);
    if (!c && (m.t === 'som' || m.t === 'on')) {
      if (ludia.size >= MAX_LUDI) return sp.posli({ t: 'plno', id: m.id });
      c = { pas: null, ton: null, k: null, zetony: 12, cas: teraz() }; ludia.set(m.id, c); pocet();
    }
    if (!c) return;
    c.videny = teraz();
    if (m.t === 'som') sp.posli({ t: 'vitaj', id: m.id, ludi: ludia.size });
    else if (m.t === 'on') {
      const v = Math.max(-3, Math.min(3, Math.round(+m.v) || 0)), drzi = c.ton && c.ton.do === null && c.k === m.k; // to isté číslo stlačenia = stále drží
      if (drzi) { c.ton.obnovene = teraz(); if (c.ton.v === v) return; }
      c.zetony = Math.min(12, c.zetony + (teraz() - c.cas) / 1000 * 12); c.cas = teraz(); if (c.zetony < 1) return; c.zetony--; // najviac 12 tónov za sekundu
      if (drzi) return posun(c.ton, v);
      pusti(c.ton); c.k = m.k; c.pas = vyberPas(c.pas); c.ton = zahraj(c.pas, v);
      sp.posli({ t: 'pas', id: m.id, k: +m.k || 0, pas: c.pas, f: vzhlad[c.pas].cislo }); // mobil si na pozadí rozsvieti ten istý pás v tých istých farbách
    } else if (m.t === 'off') pusti(c.ton);
    else if (m.t === 'koniec') { pusti(c.ton); ludia.delete(m.id); pocet(); }
  }
  setInterval(() => {
    if (teraz() - pixelyCas > 2000) for (const s of svetla) { s.svieti = false; ticho(s); } // Resolume prestal posielať
    for (const [id, c] of ludia) {
      if (c.ton && c.ton.do === null && teraz() - c.ton.obnovene > 2500) pusti(c.ton); // mobil zmizol uprostred tónu
      if (teraz() - c.videny > 12000) { pusti(c.ton); ludia.delete(id); pocet(); }
    }
  }, 500);
  let poslany = -1; setInterval(() => { if (poslany !== ludia.size && sp.posli({ t: 'ludi', ludi: ludia.size })) poslany = ludia.size; }, 1000);

  // ---------- Spojenie a QR kód ----------
  function kresliQr(kam, obsah, popis) { const q = window.qrcode(0, 'M'); q.addData(obsah); q.make(); $(kam).innerHTML = q.createSvgTag({ cellSize: 4, margin: 12, scalable: true }); $(kam).setAttribute('aria-label', popis); }
  if (MIESTNE) fetch('wifi.json').then((r) => r.json()).then(({ name }) => { // vlastná Wi-Fi bez hesla: najprv sa pripojiť, potom hrať
    if (!name) return;
    kresliQr('wifiqr', `WIFI:T:nopass;S:${name.replace(/[\\;,:"]/g, '\\$&')};;`, T.wifi + name);
    $('wifitext').textContent = `1. ${T.wifi}${name}`; $('vyzva').textContent = `2. ${T.vyzva}`; $('wifi').hidden = false; $('vstup').classList.add('dva');
  }).catch(() => {});
  let ulozeny = ''; try { ulozeny = sessionStorage.getItem('unity-kod') || ''; } catch { /* nič */ } // po obnovení stránky ostáva ten istý QR kód
  const [zAdresy] = /^[0-9][A-Z0-9]{4,8}$/.exec(Q.get('s') || '') || ['']; // ?s= posiela portfólio, ktoré ukazuje ten istý QR kód
  const kod = !zAdresy || ulozeny.slice(1) === zAdresy.slice(1) ? ulozeny : zAdresy;
  function ukazQr(k) { const adresa = new URL(`m/?s=${k}`, location.href).href; kresliQr('qr', adresa, adresa); $('vstup').hidden = false; }
  if (kod && !MIESTNE) ukazQr(kod);
  if (!MIESTNE) setTimeout(() => { if (!spojene) { T.bez = T.blok; pocet(); } }, 10000);
  const sp = window.unitySpojenie({ kod, volny: kod !== ulozeny, plato: true, sprava, stav(ano) {
    spojene = ano; pocet();
    if (!ano) return; // QR ostáva, spojenie sa vráti samo
    try { sessionStorage.setItem('unity-kod', sp.kod); } catch { /* nič */ }
    ukazQr(sp.kod);
    poslany = -1; sp.posli({ t: 'kto' }); // mobily, ktoré tu už sú, sa hneď ohlásia
  } });

  // ---------- Štart: prehliadač pustí zvuk až po kliknutí ----------
  let ctx = null;
  $('spust').onclick = async () => {
    const b = $('spust'); b.disabled = true; b.textContent = T.nacitavam;
    document.documentElement.requestFullscreen?.().catch(() => {});
    try {
      ctx = ctx || new AudioContext(); await ctx.resume();
      const z = window.unityZvuk(ctx, () => svetlu({ t: 'hudba', bpm: window.UNITY_SKLADBA.bpm })); await z.nacitaj(); zvuk = z; pocet(); z.spusti(); b.remove();
      new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),200)']))).onmessage = () => z.planuj(); // tiká aj na pozadí
    } catch (e) { console.error(e); b.disabled = false; b.textContent = T.znova; }
  };
  let pokoj; const hyb = () => { document.body.classList.remove('tiche'); clearTimeout(pokoj); pokoj = setTimeout(() => { if (zvuk) document.body.classList.add('tiche'); }, 3000); };
  addEventListener('mousemove', hyb); addEventListener('keydown', hyb); hyb();
  const klavesy = {};
  addEventListener('keydown', (e) => { const i = +e.key - 1; if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || !(i >= 0 && i < TRUBIC) || klavesy[i]) return; klavesy[i] = zahraj(vyberPas(null, i)); });
  addEventListener('keyup', (e) => { const i = +e.key - 1; if (klavesy[i]) { pusti(klavesy[i]); klavesy[i] = null; } });
  addEventListener('blur', () => { for (const i in klavesy) { pusti(klavesy[i]); klavesy[i] = null; } });

  // ---------- Obraz: 30 pásov rastie z pódia, tvar je v scena.js. Zľava doprava nad Asterami 1 až 8. ----------
  const c = $('c'), g = c.getContext('2d', { alpha: false });
  const VSTUP = LIVE ? 250 : 0;                                                  // ms, kým prejde Asterou pod plátnom
  let W, H; const pasy = [], ohyb = Array(PASOV).fill(0), paka = Array(TRUBIC).fill(0); // ohyb: -1 až 1, pásy idú hore a dole za gombíkom; paka = to isté pre ovládače v Resolume
  function rozmer() { [W, H] = window.UNITY_SCENA.rozmer([c], $('sito')); pasy.length = 0; }
  addEventListener('resize', rozmer); rozmer();

  // Každý pás má náhodné farby. Pri stlačení dostane nové (tón ich nesie nahor), voľné pásy sa menia samy, pixel po pixeli.
  const { PALETA, farby: farbyPasu, doBiela, iskri } = window.UNITY_SCENA, noveCislo = () => Math.floor(Math.random() * 1e9);
  const vzhlad = PASY.map(() => { const cislo = noveCislo(); return { cislo, ...farbyPasu(cislo), ciel: null }; });
  function prefarbi(i, tonom) {
    const f = vzhlad[i]; f.cislo = noveCislo(); f.ciel = farbyPasu(f.cislo); f.od = teraz() + (tonom ? VSTUP : 0); f.tonom = tonom;
  }
  function menFarby(f, cas) {
    if (!f.ciel) return;
    const u = (cas - f.od) / HORE;
    for (let j = 0; j <= N; j++) if (u >= (f.tonom ? j / N : (j * 73 % (N + 1)) / N)) { f.pixely[j] = f.ciel.pixely[j]; f.ziara[j] = f.ciel.ziara[j]; }
    if (u >= 1) f.ciel = null;
  }
  let dalsiaZmena = 0;

  const iskry = [], hladina = new Float32Array(PASOV), bieleVsetky = Array.from({ length: PASOV }, () => new Float32Array(N + 1));
  // Konár preberá farbu z Resolume: odtien = posledná farba pixelu, prevzate = 0 (vlastná farba) až 1 (celá farba z Resolume). Po zhasnutí sa vlastná vráti asi za sekundu.
  const odtien = new Float32Array(PASOV * BODOV * 3), prevzate = new Float32Array(PASOV * BODOV);
  function preberFarby(dt, ide) {
    for (let n = 0; n < prevzate.length; n++) {
      const sila = ide ? Math.max(pixely[n * 3], pixely[n * 3 + 1], pixely[n * 3 + 2]) : 0, ciel = sila < 3 ? 0 : Math.min(1, sila / 64); // aj tmavomodrá prebije vlastnú farbu
      if (ciel > 0) for (let k = 0; k < 3; k++) odtien[n * 3 + k] = pixely[n * 3 + k] / sila * 255;
      prevzate[n] = ciel >= prevzate[n] ? ciel : prevzate[n] + (ciel - prevzate[n]) * (1 - Math.exp(-dt * 4)); if (prevzate[n] < .01) prevzate[n] = 0;
    }
  }
  const BIELEJ = [0, .5, .4, .25], farby = [], VLASTNE = BIELEJ.map((b) => PALETA.map((c) => `rgb(${doBiela(c, b)})`)); // koľko bielej je v páse, vlnkách, okolí tónu, pixeloch tónu
  const bodPixelu = (j) => Math.min(BODOV - 1, Math.floor(j / N * BODOV));
  function farbaKonara(i, j, druh, f) { // bod j na páse i, f = farba z palety. Pre každý pixel z Resolume sa počíta len raz za snímku.
    const n = i * BODOV + bodPixelu(j), w = prevzate[n]; if (!w) return VLASTNE[druh][f];
    const kluc = (druh * PALETA.length + f) * prevzate.length + n; if (farby[kluc]) return farby[kluc];
    return farby[kluc] = `rgb(${doBiela(PALETA[f].map((c, k) => c + (odtien[n * 3 + k] - c) * w), BIELEJ[druh])})`;
  }

  const jadro = (p, j) => { const s = j < N * .4 ? 1 : 2; g.fillRect(Math.round(p[0] - s / 2), Math.round(p[1] - 1), s, 2); }; // v kmeni tenšie, aby bolo vidno jednotlivé pásy
  // Svetlo z Resolume cez vlastný obraz konára. Čierna = priehľadná, takže bez klipu sa nič nemení.
  function farbyPixelov(i) { // farba v každom bode pásu, plynulý prechod medzi stredmi pixelov
    return Array.from({ length: N + 1 }, (_, j) => {
      const x = Math.max(0, Math.min(BODOV - 1, j / N * BODOV - .5)), p = Math.floor(x), q = Math.min(BODOV - 1, p + 1), f = x - p;
      const c = [0, 1, 2].map((k) => pixely[(i * BODOV + p) * 3 + k] * (1 - f) + pixely[(i * BODOV + q) * 3 + k] * f), sila = Math.max(...c);
      return sila < 3 ? null : [c.map((v) => Math.round(v / sila * 255)).join(), sila / 255];
    });
  }
  function kresliPixely(b, farba, biele, tlm) {
    g.lineCap = 'butt';
    for (let j = 0; j < N; j += 6) {
      const f = farba[j + 3]; if (!f) continue;
      g.beginPath(); for (let k = j; k <= j + 6; k++) g.lineTo(b[k][0], b[k][1]);
      for (const [sirka, a] of [[6, .2], [3, .45]]) { g.lineWidth = sirka; g.strokeStyle = `rgba(${f[0]},${a * f[1] * tlm})`; g.stroke(); }
    }
    g.lineCap = 'round'; g.globalCompositeOperation = 'source-over'; // jadro má presnú farbu z Resolume, nemieša sa s vlastnou; ťuknutie človeka ostáva navrchu
    for (let j = 0; j <= N; j++) { const f = farba[j]; if (f && !biele[j]) { g.fillStyle = `rgba(${f[0]},${f[1]})`; jadro(b[j], j); } }
    g.globalCompositeOperation = 'lighter';
  }
  const pokojne = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vratene = Array(TRUBIC).fill(0); let minule = 0;
  function snimka(cas) {
    requestAnimationFrame(snimka);
    const dt = Math.min(.05, (cas - minule) / 1000); minule = cas;
    while (tony.length && tony[0].do !== null && cas - tony[0].do > HORE + VSTUP + 400) tony.shift();
    const u = zvuk ? zvuk.urovne() : null;
    const krok = (drzany) => 1 - Math.exp(-dt * (drzany ? 12 : 2.5)); // späť do stredu rovnako pomaly ako krúžok na mobile
    for (let i = 0; i < TRUBIC; i++) {
      const drzany = tony.findLast((t) => t.trubica === i && t.do === null);
      paka[i] += ((drzany ? drzany.v / 3 : 0) - paka[i]) * krok(drzany);
      if (drzany || !vratit[i] || cas - vratene[i] < 33) continue;
      vratene[i] = cas; vratit[i] = Math.abs(paka[i]) >= .01; svetlu({ t: 'v', trubica: i + 1, v: vratit[i] ? paka[i] * 3 : 0 });
    }
    for (let i = 0; i < PASOV; i++) {
      const drzany = tony.findLast((t) => t.pas === i && t.do === null), z = ohyb[i];
      ohyb[i] += ((drzany ? drzany.v / 3 : 0) - z) * krok(drzany); if (Math.abs(ohyb[i]) < .003) ohyb[i] = 0;
      if (!pasy[i] || ohyb[i] !== z) pasy[i] = window.UNITY_SCENA.pas(i, W, H, ohyb[i]);
    }
    for (let i = 0; i < PASOV; i++) { // hudba hýbe svetlom, aj keď nikto nehrá; bez hudby pomaly dýcha
      const x = i / (PASOV - 1) * (TRUBIC - 1), p = Math.floor(x), ciel = u ? u[p] + ((u[p + 1] ?? u[p]) - u[p]) * (x - p) : .22 + .12 * Math.sin(cas / 1400 + i * .22); hladina[i] += (ciel - hladina[i]) * (ciel > hladina[i] ? .5 : .12);
    }
    if (cas > dalsiaZmena && !pokojne) { // asi dvakrát za sekundu zmení farby jeden pás, na ktorom práve nikto nehrá
      dalsiaZmena = cas + 300 + Math.random() * 500; const volne = PASY.filter((i) => !vzhlad[i].ciel && !tony.some((t) => t.pas === i));
      if (volne.length) prefarbi(volne[Math.floor(Math.random() * volne.length)], false);
    }
    const ide = cas - pixelyCas < 2000; preberFarby(dt, ide); farby.length = 0; // Resolume mlčí 2 s: ostane len vlastný obraz
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
    // Najprv svetlo okolo pásov (sčítava sa), potom pixely cez seba (nesčítavajú sa, inak by pri viacerých ľuďoch bolo všetko biele).
    const tlm = Math.min(1, 6 / Math.max(1, new Set(tony.map((t) => t.pas)).size)), pixelyPasov = [], tonyPasov = []; // tlm: čím viac pásov hrá, tým slabšie svetlo okolo
    pasy.forEach((b, i) => {
      const h = hladina[i], jas = .16 + .84 * h, biele = bieleVsetky[i], f = vzhlad[i]; biele.fill(0); menFarby(f, cas); let zije = 0;
      for (const t of tony) if (t.pas === i) {
        const [od, po] = usek(t, cas - VSTUP, HORE); if (po <= 0 || od > 1.05) continue; zije = Math.max(zije, 1);
        for (let j = Math.max(0, Math.floor(od * N)); j <= Math.min(N, po * N); j++) biele[j] = Math.max(biele[j], t.do === null ? .78 + .22 * Math.sin(cas / 70 - j * .35) : 1);
        if (po >= 1 && od <= 1 && !pokojne) for (let k = 0; k < 2; k++) if (Math.random() < dt * 45) { const [x, y] = b[N], a = -Math.PI / 2 + (Math.random() - .5) * 2.6, v = W * (.05 + Math.random() * .13); iskry.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 1, f: PALETA[f.pixely[Math.floor(Math.random() * (N + 1))]] }); }
      }
      const ciara = (od, po, sirka, druh, a) => { // svetlo okolo pásu, po kúskoch jednej farby
        g.lineCap = 'butt'; g.lineWidth = sirka; g.globalAlpha = a;
        for (let j = od; j < po;) { const x = farbaKonara(i, j, druh, f.ziara[j]); g.beginPath(); g.lineTo(b[j][0], b[j][1]); while (j < po && farbaKonara(i, j, druh, f.ziara[j]) === x) { j++; g.lineTo(b[j][0], b[j][1]); } g.strokeStyle = x; g.stroke(); }
      };
      ciara(0, N, 5 + 3 * h, 0, .04 + .07 * h + .05 * zije); ciara(0, N, 3, 0, .06 + .10 * h);
      pixelyPasov.push(() => {
        let px = -1, py = -1; g.globalAlpha = Math.min(1, jas + .25 * zije); // každý pixel má svoju farbu
        for (let j = 0; j <= N; j++) { const x = Math.round(b[j][0] - .5), y = Math.round(b[j][1] - .5); if (x === px && y === py) continue; px = x; py = y; if (!biele[j]) { g.fillStyle = farbaKonara(i, j, 0, f.pixely[j]); g.fillRect(x, y, 1, 1); } }
        // vlnky hudby bežia hadicou nahor
        if (u) for (let j = 0; j <= N; j += 1) { const w = Math.max(0, Math.sin(cas / 260 - j * .16 + i)) ** 6 * h; if (w > .08) { g.globalAlpha = Math.min(1, w * .8); g.fillStyle = farbaKonara(i, j, 1, f.pixely[j]); g.fillRect(Math.round(b[j][0] - .5), Math.round(b[j][1] - .5), 1, 1); } }
      });
      if (zije) {
        for (let j = 0; j <= N; j++) if (biele[j]) { let k = j; while (k < N && biele[k + 1]) k++; ciara(j, k, 7, 0, .4 * tlm); ciara(j, k, 3.4, 2, .35 * tlm); j = k; }
        tonyPasov.push(() => { for (let j = 0; j <= N; j++) if (biele[j]) { g.globalAlpha = biele[j]; g.fillStyle = iskri(j, cas) ? '#fff' : farbaKonara(i, j, 3, f.pixely[j]); jadro(b[j], j); } });
      }
    });
    g.globalCompositeOperation = 'source-over'; for (const kresli of pixelyPasov) kresli(); g.globalAlpha = 1; g.globalCompositeOperation = 'lighter';
    if (ide) pasy.forEach((b, i) => kresliPixely(b, farbyPixelov(i), bieleVsetky[i], tlm));
    g.globalCompositeOperation = 'source-over'; for (const kresli of tonyPasov) kresli(); g.globalAlpha = 1; g.globalCompositeOperation = 'lighter';
    for (let i = iskry.length - 1; i >= 0; i--) { const p = iskry[i]; p.z -= dt * .75; if (p.z <= 0) { iskry.splice(i, 1); continue; } p.vy += H * .16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.fillStyle = `rgba(${p.f.map((x, k) => Math.round(x + (255 - x) * p.z ** (k === 2 ? 2 : 1)))},${p.z.toFixed(2)})`; g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
    if (iskry.length > 700) iskry.splice(0, iskry.length - 700);
  }
  requestAnimationFrame(snimka);

})();
