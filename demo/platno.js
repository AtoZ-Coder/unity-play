// PLÁTNO: QR kód, hudba, obraz v pixeloch a správy pre Adamov server, ktorý spúšťa klipy v Resolume.
// Zo servera (http://…/demo/) sa pripojí sám. Z GitHub Pages treba ?live=1 a server na tomto istom počítači.
// Skúška bez mobilu: klávesy 1–8 hrajú na trubiciach (ťuknúť alebo držať).
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search);
  const MIESTNE = location.protocol === 'http:', LIVE = MIESTNE || Q.get('live') === '1', TRUBIC = 8, MAX_LUDI = 100;
  let jazyk = Q.get('lang'); try { jazyk = jazyk || localStorage.getItem('festival-lang'); } catch { /* ide aj bez */ }
  const SK = jazyk ? jazyk === 'sk' : /^(sk|cs)/i.test(navigator.language || '');
  const T = SK
    ? { spust: 'Spustiť hudbu', nacitavam: 'Načítavam hudbu', znova: 'Hudba sa nenačítala, skúsiť znova', vyzva: 'Naskenuj a hraj', wifi: 'Pripoj sa na Wi-Fi ', spat: 'Späť na portfólio', ludi: (n) => (n === 1 ? 'človek hrá s nami' : n > 1 && n < 5 ? 'ľudia hrajú s nami' : 'ľudí hrá s nami'), bez: 'Spájam sa s mobilmi' }
    : { spust: 'Start the music', nacitavam: 'Loading the music', znova: 'The music did not load, try again', vyzva: 'Scan and play', wifi: 'Join the Wi-Fi ', spat: 'Back to the portfolio', ludi: (n) => (n === 1 ? 'person is playing' : 'people are playing'), bez: 'Connecting to phones' };
  document.documentElement.lang = SK ? 'sk' : 'en';
  $('spust').textContent = T.spust; $('vyzva').textContent = T.vyzva; $('spat').textContent = T.spat; $('kolko').textContent = T.bez;

  // ---------- Server s Resolume ----------
  //   { t:"ton", trubica:1..8, on:true|false, v:-3..3 }   začiatok a koniec tónu
  //   { t:"v", trubica, v }                               gombík sa posunul počas držania, alebo sa po pustení vracia do stredu
  //   { t:"hudba", bpm }                                  začiatok každého kola hudby
  //   { t:"stav", ludia, hra }                            počet ľudí a či hrá hudba
  // Späť chodia pixely z Resolume, 388 bajtov: 4 bajty číslo snímky, potom 8 konárov × 16 pixelov × R G B, pixel 1 = pri pódiu.
  const BODOV = 16; let svetlo = null, pixely = null, pixelyCas = -1e9;
  const svetlu = (m) => { if (svetlo && svetlo.readyState === 1) svetlo.send(JSON.stringify(m)); };
  const posliStav = () => svetlu({ t: 'stav', ludia: ludia.size, hra: !!zvuk });
  if (LIVE) (function pripoj() { svetlo = new WebSocket(`ws://${MIESTNE ? location.host : 'localhost:8090'}/screen`); svetlo.binaryType = 'arraybuffer'; svetlo.onopen = posliStav; svetlo.onmessage = ({ data }) => { if (data.byteLength === 4 + TRUBIC * BODOV * 3) { pixely = new Uint8Array(data, 4); pixelyCas = performance.now(); hrajPixely(); } }; svetlo.onclose = () => { svetlo = null; setTimeout(pripoj, 1000); }; })();

  // ---------- Ľudia a tóny ----------
  const ludia = new Map(); // id -> { trubica, videny, ton }
  const tony = [];         // { trubica, v, od, do (null = drží), zvuk, obnovene }
  const kolky = Array(TRUBIC).fill(0), vratit = Array(TRUBIC).fill(false); // vratit = ovládač v Resolume ešte nie je v strede
  let zvuk = null, spojene = false;
  const teraz = () => performance.now();
  function zahraj(trubica, v = 0) {
    const naraz = tony.filter((x) => x.do === null).length + 1;
    const t = { trubica, v, od: teraz(), do: null, obnovene: teraz(), zvuk: zvuk ? zvuk.ton(trubica, kolky[trubica]++, naraz, v) : null };
    if (v) vratit[trubica] = true;
    svetlu({ t: 'ton', trubica: trubica + 1, on: true, v });
    tony.push(t); if (tony.length > 400) tony.splice(0, tony.length - 400);
    return t;
  }
  function pusti(t) { if (!t || t.do !== null) return; t.do = teraz(); if (t.zvuk) t.zvuk.pusti(); svetlu({ t: 'ton', trubica: t.trubica + 1, on: false }); }
  function posun(t, v) { t.v = v; vratit[t.trubica] = true; if (t.zvuk) t.zvuk.posun(v); svetlu({ t: 'v', trubica: t.trubica + 1, v }); }

  // ---------- Svetlo z Resolume hrá: konár = nástroj, výška svetla = výška tónu, jas = hlasitosť ----------
  // Ide len do zvuku, nikdy nie späť do Resolume, inak by sa spúšťali navzájom dokola.
  const svetla = Array.from({ length: TRUBIC }, () => ({ svieti: false, v: 0, ton: null, od: -1e9, zmena: 0 }));
  function ticho(s) { if (s.ton) s.ton.pusti(); s.ton = null; }
  function hrajPixely() {
    if (!zvuk) return;
    svetla.forEach((s, i) => {
      let jas = 0, vaha = 0, sucet = 0;
      for (let p = 0; p < BODOV; p++) { const k = (i * BODOV + p) * 3, x = Math.max(pixely[k], pixely[k + 1], pixely[k + 2]) / 255; jas = Math.max(jas, x); vaha += x * x; sucet += x * x * p; }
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
      const obsadene = Array(TRUBIC).fill(0); for (const x of ludia.values()) obsadene[x.trubica]++;
      const najmenej = Math.min(...obsadene), volne = obsadene.flatMap((x, i) => (x === najmenej ? [i] : []));
      c = { trubica: volne[Math.floor(Math.random() * volne.length)], ton: null, k: null, zetony: 12, cas: teraz() }; ludia.set(m.id, c); pocet();
    }
    if (!c) return;
    c.videny = teraz();
    if (m.t === 'som') sp.posli({ t: 'vitaj', id: m.id, trubica: c.trubica + 1, ludi: ludia.size });
    else if (m.t === 'on') {
      const v = Math.max(-3, Math.min(3, Math.round(+m.v) || 0)), drzi = c.ton && c.ton.do === null && c.k === m.k; // to isté číslo stlačenia = stále drží
      if (drzi) { c.ton.obnovene = teraz(); if (c.ton.v === v) return; }
      c.zetony = Math.min(12, c.zetony + (teraz() - c.cas) / 1000 * 12); c.cas = teraz(); if (c.zetony < 1) return; c.zetony--; // najviac 12 tónov za sekundu
      if (drzi) return posun(c.ton, v);
      pusti(c.ton); c.k = m.k; c.ton = zahraj(c.trubica, v);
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
  let kod = ''; try { kod = sessionStorage.getItem('unity-kod') || ''; } catch { /* nič */ } // po obnovení stránky ostáva ten istý QR kód
  const sp = window.unitySpojenie({ kod, plato: true, sprava, stav(ano) {
    spojene = ano; pocet();
    if (!ano) return; // QR ostáva, spojenie sa vráti samo
    try { sessionStorage.setItem('unity-kod', sp.kod); } catch { /* nič */ }
    const adresa = new URL(`m/?s=${sp.kod}`, location.href).href;
    kresliQr('qr', adresa, adresa); $('vstup').hidden = false;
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
  addEventListener('keydown', (e) => { const i = +e.key - 1; if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || !(i >= 0 && i < TRUBIC) || klavesy[i]) return; klavesy[i] = zahraj(i); });
  addEventListener('keyup', (e) => { const i = +e.key - 1; if (klavesy[i]) { pusti(klavesy[i]); klavesy[i] = null; } });
  addEventListener('blur', () => { for (const i in klavesy) { pusti(klavesy[i]); klavesy[i] = null; } });

  // ---------- Obraz: 8 hadíc rastie z pódia. Zľava doprava = Astera 1 až 8. ----------
  const c = $('c'), g = c.getContext('2d', { alpha: false, willReadFrequently: true }), N = 120, HORE = 1100; // ms, kým svetlo vybehne hadicou
  const VSTUP = LIVE ? 250 : 0;                                                  // ms, kým prejde Asterou pod plátnom
  const KONCE = [[.17, .72], [.27, .52], [.355, .24], [.455, .08], [.55, .11], [.64, .25], [.735, .5], [.85, .68]];
  let W, H, hadice = [], ohyb = Array(TRUBIC).fill(0); // ohyb: -1 až 1, konáre idú hore a dole za gombíkom
  function rozmer() {
    const dpr = devicePixelRatio || 1, bod = Math.max(3, Math.round(innerWidth * dpr / (innerWidth > innerHeight ? 240 : 110))) / dpr; // bod = celý počet pixelov displeja
    W = c.width = Math.ceil(innerWidth / bod); H = c.height = Math.ceil(innerHeight / bod); c.style.width = `${W * bod}px`; c.style.height = `${H * bod}px`;
    const m = Math.max(1, Math.round(bod * dpr * 0.2)) / dpr;
    $('sito').style.background = `linear-gradient(90deg,transparent ${bod - m}px,#000 0) 0 0/${bod}px 100%,linear-gradient(transparent ${bod - m}px,#000 0) 0 0/100% ${bod}px`;
  }
  function ohni() {
    hadice = KONCE.map(([ex, ey], i) => {
      const z = ohyb[i], X = ex * W, Y = Math.max(.03, ey - z * .13) * H, sx = W * (.5 + (i - 3.5) * .012), sy = H + 3, c1 = [W * (.5 + (ex - .5) * .12), H * .62], c2 = [X + (W * .5 - X) * .35, Y + H * .16], b = [];
      for (let j = 0; j <= N; j++) { const u = j / N, v = 1 - u, vl = Math.sin(u * 20 + i) * W * (.007 + .009 * Math.abs(z)) * Math.sin(u * Math.PI); b.push([v ** 3 * sx + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u ** 3 * X + vl, v ** 3 * sy + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u ** 3 * Y]); }
      return b;
    });
  }
  addEventListener('resize', rozmer); rozmer();

  const R = 232, G = 57, B = 31, iskry = [], hladina = new Float32Array(TRUBIC), bieleVsetky = Array.from({ length: TRUBIC }, () => new Float32Array(N + 1));
  // Kde je tón práve rozsvietený: 0 = začiatok hadice, 1 = koniec. Krátke ťuknutie je krátky pulz, držanie súvislé svetlo.
  function usek(t, cas, dlzka) {
    const hlava = (cas - t.od) / dlzka, koniec = t.do === null ? cas : Math.max(t.do, t.od + 170);
    return [Math.max(0, (cas - koniec) / dlzka), hlava];
  }
  // Konár preberá farbu z Resolume: odtien = posledná farba pixelu, prevzate = 0 (červená) až 1 (celá farba). Po zhasnutí sa červená vráti asi za sekundu.
  const odtien = new Float32Array(TRUBIC * BODOV * 3), prevzate = new Float32Array(TRUBIC * BODOV);
  function preberFarby(dt, ide) {
    for (let n = 0; n < prevzate.length; n++) {
      const sila = ide ? Math.max(pixely[n * 3], pixely[n * 3 + 1], pixely[n * 3 + 2]) : 0, ciel = sila < 3 ? 0 : Math.min(1, sila / 64); // aj tmavomodrá je modrá, nie červená
      if (ciel > 0) for (let k = 0; k < 3; k++) odtien[n * 3 + k] = pixely[n * 3 + k] / sila * 255;
      prevzate[n] = ciel >= prevzate[n] ? ciel : prevzate[n] + (ciel - prevzate[n]) * (1 - Math.exp(-dt * 4)); if (prevzate[n] < .01) prevzate[n] = 0;
    }
  }
  const zafarbeny = (i) => prevzate.subarray(i * BODOV, (i + 1) * BODOV).some((x) => x > 0);
  function farbaKonara(i, j, vlastna, svetlejsia = 0) { // bod j na konári i; vlastna = farba bez Resolume
    const n = i * BODOV + Math.min(BODOV - 1, Math.floor(j / N * BODOV)), w = prevzate[n];
    return vlastna.map((c, k) => { const o = odtien[n * 3 + k]; return Math.round(c + (o + (255 - o) * svetlejsia - c) * w); });
  }

  // Svetlo z Resolume cez vlastný obraz konára. Čierna = priehľadná, takže bez klipu sa nič nemení.
  function kresliPixely(b, i) {
    const farba = (j) => { // plynulý prechod medzi stredmi pixelov
      const x = Math.max(0, Math.min(BODOV - 1, j / N * BODOV - .5)), p = Math.floor(x), q = Math.min(BODOV - 1, p + 1), f = x - p;
      const c = [0, 1, 2].map((k) => pixely[(i * BODOV + p) * 3 + k] * (1 - f) + pixely[(i * BODOV + q) * 3 + k] * f), sila = Math.max(...c);
      return sila < 3 ? null : [c.map((v) => Math.round(v / sila * 255)).join(), sila / 255];
    };
    g.lineCap = 'butt';
    for (let j = 0; j < N; j += 4) {
      const f = farba(j + 2); if (!f) continue;
      for (const [sirka, a] of [[9, .22], [4.5, .5]]) { g.beginPath(); for (let k = j; k <= j + 4; k++) g.lineTo(b[k][0], b[k][1]); g.lineWidth = sirka; g.strokeStyle = `rgba(${f[0]},${a * f[1]})`; g.stroke(); }
    }
    g.lineCap = 'round'; g.globalCompositeOperation = 'source-over'; // jadro má presnú farbu z Resolume, nemieša sa s červenou; ťuknutie človeka ostáva navrchu
    for (let j = 0; j <= N; j++) { const f = farba(j); if (f && !bieleVsetky[i][j]) { g.fillStyle = `rgba(${f[0]},${f[1]})`; g.fillRect(Math.round(b[j][0] - 1), Math.round(b[j][1] - 1), 2, 2); } }
    g.globalCompositeOperation = 'lighter';
  }
  const pokojne = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vratene = Array(TRUBIC).fill(0); let minule = 0;
  function snimka(cas) {
    requestAnimationFrame(snimka);
    const dt = Math.min(.05, (cas - minule) / 1000); minule = cas;
    while (tony.length && tony[0].do !== null && cas - tony[0].do > HORE + VSTUP + 400) tony.shift();
    const u = zvuk ? zvuk.urovne() : null;
    for (let i = 0; i < TRUBIC; i++) {
      const drzany = tony.findLast((t) => t.trubica === i && t.do === null);
      ohyb[i] += ((drzany ? drzany.v / 3 : 0) - ohyb[i]) * (1 - Math.exp(-dt * (drzany ? 12 : 2.5))); // späť do stredu rovnako pomaly ako krúžok na mobile
      if (drzany || !vratit[i] || cas - vratene[i] < 33) continue;
      vratene[i] = cas; vratit[i] = Math.abs(ohyb[i]) >= .01; svetlu({ t: 'v', trubica: i + 1, v: vratit[i] ? ohyb[i] * 3 : 0 });
    }
    ohni();
    for (let i = 0; i < TRUBIC; i++) { // hudba hýbe svetlom, aj keď nikto nehrá; bez hudby pomaly dýcha
      const ciel = u ? u[i] : .22 + .12 * Math.sin(cas / 1400 + i * .8); hladina[i] += (ciel - hladina[i]) * (ciel > hladina[i] ? .5 : .12);
    }
    const ide = cas - pixelyCas < 2000; preberFarby(dt, ide); // Resolume mlčí 2 s: ostane len vlastný obraz
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
    hadice.forEach((b, i) => {
      const h = hladina[i], jas = .16 + .84 * h, biele = bieleVsetky[i]; biele.fill(0); let zije = 0;
      for (const t of tony) if (t.trubica === i) {
        const [od, po] = usek(t, cas - VSTUP, HORE); if (po <= 0 || od > 1.05) continue; zije = Math.max(zije, 1);
        for (let j = Math.max(0, Math.floor(od * N)); j <= Math.min(N, po * N); j++) biele[j] = Math.max(biele[j], t.do === null ? .78 + .22 * Math.sin(cas / 70 - j * .35) : 1);
        if (po >= 1 && od <= 1 && !pokojne) for (let k = 0; k < 2; k++) if (Math.random() < dt * 45) { const [x, y] = b[N], a = -Math.PI / 2 + (Math.random() - .5) * 2.6, v = W * (.05 + Math.random() * .13); iskry.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 1, f: farbaKonara(i, N, [255, 60, 30]) }); }
      }
      const ciara = (od, po, sirka, farba) => { g.beginPath(); for (let j = od; j <= po; j++) g.lineTo(b[j][0], b[j][1]); g.lineWidth = sirka; g.strokeStyle = farba; g.stroke(); };
      const zafarb = zafarbeny(i);
      const vlastna = (od, po, sirka, a) => { // vo farbe konára; po kúskoch len vtedy, keď ju mení Resolume
        if (!zafarb) return ciara(od, po, sirka, `rgba(${R},${G},${B},${a})`);
        g.lineCap = 'butt'; for (let j = od; j < po; j += 4) ciara(j, Math.min(po, j + 4), sirka, `rgba(${farbaKonara(i, Math.min(po, j + 2), [R, G, B])},${a})`); g.lineCap = 'round';
      };
      vlastna(0, N, 9 + 6 * h, .05 + .10 * h + .05 * zije); vlastna(0, N, 4.5, .10 + .16 * h); vlastna(0, N, 1.6, Math.min(1, jas + .25 * zije));
      // vlnky hudby bežia hadicou nahor
      if (u) for (let j = 0; j <= N; j += 1) { const w = Math.max(0, Math.sin(cas / 260 - j * .16 + i)) ** 6 * h; if (w > .08) { g.fillStyle = `rgba(${farbaKonara(i, j, [255, 150, 110], .5)},${w * .8})`; g.fillRect(Math.round(b[j][0] - .5), Math.round(b[j][1] - .5), 1, 1); } }
      for (let j = 0; j <= N; j++) if (biele[j]) { let k = j; while (k < N && biele[k + 1]) k++; vlastna(j, k, 7, .4); ciara(j, k, 3.4, `rgba(${farbaKonara(i, j, [255, 200, 180], .75)},.35)`); for (let q = j; q <= k; q++) { g.fillStyle = `rgba(255,255,255,${biele[q]})`; g.fillRect(Math.round(b[q][0] - 1), Math.round(b[q][1] - 1), 2, 2); } j = k; }
    });
    if (ide) hadice.forEach(kresliPixely);
    for (let i = iskry.length - 1; i >= 0; i--) { const p = iskry[i]; p.z -= dt * .75; if (p.z <= 0) { iskry.splice(i, 1); continue; } p.vy += H * .16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.fillStyle = `rgba(${p.f.map((x, k) => Math.round(x + (255 - x) * p.z ** (k === 2 ? 2 : 1)))},${p.z})`; g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
    if (iskry.length > 1500) iskry.splice(0, iskry.length - 1500);
  }
  requestAnimationFrame(snimka);

})();
