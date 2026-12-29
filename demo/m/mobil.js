// MOBIL: celý displej je jeden gombík. Ťuknutie = krátky tón, držanie = ťahavý tón, posun prsta hore a dole = vyšší a nižší tón.
// Zámerne bez modulov a novej syntaxe (ES2015), aby to bežalo aj na starších telefónoch.
//   mobil -> plátno: som (každé 4 s), on {k = číslo stlačenia, v = poloha gombíka -3 až 3} (počas držania každú sekundu a pri posune), off, koniec
//   plátno -> mobil: vitaj {ludi}, pas {k, pas = ktorý pás hrá toto stlačenie, 0 až 29, f = číslo jeho farieb}, ludi, kto (ohlás sa), plno
(function () {
  'use strict';
  var $ = function (i) { return document.getElementById(i); }, telo = document.body;
  var SK = /^(sk|cs)/i.test(navigator.language || '');
  var T = SK
    ? { tuk: 'Ťukni alebo podrž', hras: 'Hráš', pripajam: 'Pripájam', znova: 'Pripájam znova', plno: 'Je plno, skús o chvíľu', qr: 'Naskenuj QR kód na plátne', caka: 'Čakám na plátno', rada: 'Ťuknutie je krátky tón, držanie dlhý. Posúvaj hore a dole.', ludi: 'Hráčov: ' }
    : { tuk: 'Tap or hold', hras: 'Playing', pripajam: 'Connecting', znova: 'Connecting again', plno: 'Full, try again soon', qr: 'Scan the QR code on the screen', caka: 'Waiting for the screen', rada: 'Tap for a short tone, hold for a long one. Slide up and down.', ludi: 'Players: ' };
  document.documentElement.lang = SK ? 'sk' : 'en';
  var kod = (/[?&]s=([0-9][A-Z0-9]{4,8})\b/.exec(location.search) || [])[1];

  // Náhodné číslo telefónu, aby po výpadku ostal tým istým hráčom. Nič iné sa neukladá.
  var id = ''; try { id = sessionStorage.getItem('unity-id') || ''; } catch (e) { /* ide aj bez */ }
  if (!/^[a-z0-9]{8,24}$/.test(id)) { id = ''; while (id.length < 14) id += Math.random().toString(36).slice(2, 9); id = id.slice(0, 14); try { sessionStorage.setItem('unity-id', id); } catch (e) { /* ide aj bez */ } }

  var spojene = false, bolo = false, vitany = 0, plno = false, ludi = 0, k = 0, drzi = false, opakuj = null, sp = null;
  function ide() { return spojene && Date.now() - vitany < 13000; }
  function popis() {
    var s = !kod ? T.qr : !spojene ? (bolo ? T.znova : T.pripajam) : plno ? T.plno : !ide() ? T.caka : drzi ? T.hras : T.tuk;
    if ($('slovo').textContent !== s) $('slovo').textContent = s;
    $('pocet').textContent = ide() ? T.ludi + ludi : ''; $('rada').textContent = ide() ? T.rada : '';
    telo.className = (ide() ? '' : 'stoji') + (drzi ? ' hra' : '');
  }
  function som() { if (sp && !document.hidden) sp.posli({ t: 'som', id: id }); }

  // ---------- Posúvanie: krúžok ide za prstom (7 stupňov) a po pustení sa pomaly vráti do stredu ----------
  var v = 0, poslane = 0, brzda = null, draha = 0, y0 = null, v0 = 0, poloha = 0, navrat = 0;
  function posunNa(x) {
    poloha = x = Math.max(-3, Math.min(3, x));
    var px = -x / 3 * draha; $('hadica').style.transform = 'translateY(' + px + 'px)'; $('slovo').style.transform = 'translate(-50%,-50%) translateY(' + px + 'px)';
    if (Math.round(x) === v) return;
    v = Math.round(x); if (!brzda) posliPosun(); // najviac 16 správ za sekundu, posledná poloha sa nestratí
  }
  function vratSa() {
    cancelAnimationFrame(navrat); var minule = 0;
    navrat = requestAnimationFrame(function krok(cas) {
      if (drzi || !poloha) return;
      var dalej = minule ? poloha * Math.exp((minule - cas) / 400) : poloha; minule = cas; // 400 ms = rýchlosť návratu, v strede je asi za 1,5 s
      posunNa(Math.abs(dalej) < 0.01 ? 0 : dalej); navrat = requestAnimationFrame(krok);
    });
  }
  function posliPosun() {
    brzda = null; if (!drzi || v === poslane || !ide()) return;
    ton(); brzda = setTimeout(posliPosun, 60);
  }
  function ton() { poslane = v; sp.posli({ t: 'on', id: id, k: k, v: v }); }
  function prstNa(y) { if (y0 !== null) posunNa(v0 + (y0 - y) / Math.max(30, draha / 3)); }

  // ---------- Gombík ----------
  function stlac() {
    k++; drzi = true; popis(); nezhasni();
    if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* nevadí */ }
    if (!ide()) return; // tóny sa neodkladajú na neskôr
    ton(); clearInterval(opakuj); opakuj = setInterval(ton, 1000);
  }
  function pust() { if (!drzi) return; drzi = false; y0 = null; vratSa(); zhasni(); clearInterval(opakuj); if (sp) sp.posli({ t: 'off', id: id }); popis(); }
  var g = $('gombik'), prsty = {}, hybe = null; // hybe = prst, ktorý posúva
  function ziadny() { for (var p in prsty) return false; return true; }
  function pustPrst(e) { delete prsty[e.pointerId]; if (ziadny()) pust(); }
  if (window.PointerEvent) {
    g.addEventListener('pointerdown', function (e) { if (e.button) return; if (ziadny()) { y0 = e.clientY; v0 = poloha; hybe = e.pointerId; } prsty[e.pointerId] = 1; stlac(); });
    window.addEventListener('pointermove', function (e) { if (e.pointerId === hybe && prsty[hybe]) prstNa(e.clientY); });
    window.addEventListener('pointerup', pustPrst); window.addEventListener('pointercancel', pustPrst);
  } else {
    g.addEventListener('touchstart', function (e) { e.preventDefault(); if (y0 === null) { y0 = e.touches[0].clientY; v0 = poloha; } stlac(); }, { passive: false });
    window.addEventListener('touchmove', function (e) { prstNa(e.touches[0].clientY); });
    window.addEventListener('touchend', function (e) { if (!e.touches.length) pust(); }); window.addEventListener('touchcancel', pust);
    g.addEventListener('mousedown', stlac); window.addEventListener('mouseup', pust);
  }
  g.addEventListener('keydown', function (e) { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); posunNa(v + (e.key === 'ArrowUp' ? 1 : -1)); if (!drzi) vratSa(); } if ((e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (!e.repeat) stlac(); } });
  g.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pust(); } });
  // čítačka obrazovky posiela len „click“ bez dotyku: zahrá krátky tón
  g.addEventListener('click', function (e) { if (e.detail === 0 && !drzi) { stlac(); setTimeout(pust, 150); } });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  function vsetkoPust() { prsty = {}; pust(); }
  window.addEventListener('blur', vsetkoPust);
  document.addEventListener('visibilitychange', function () { if (document.hidden) vsetkoPust(); else som(); });
  window.addEventListener('pagehide', function () { vsetkoPust(); if (sp) sp.posli({ t: 'koniec', id: id }); });
  window.addEventListener('pageshow', som);
  var zamok = null; // displej nezhasne, ak to telefón dovolí
  function nezhasni() { if (!zamok && navigator.wakeLock) { zamok = true; navigator.wakeLock.request('screen').then(function (z) { zamok = z; z.onrelease = function () { zamok = null; }; }, function () { zamok = null; }); } }

  // ---------- Pozadie: tá istá scéna ako na plátne. Svieti len pás, na ktorom hrá tento mobil. ----------
  var S = window.UNITY_SCENA, tony = [], W, H, bezi = false; // tony: { pas, f = farby, od, do (null = držím), z = ohyb }
  var SVETLE = S.PALETA.map(function (c) { return 'rgb(' + S.doBiela(c, 0.25) + ')'; });
  function kresliPlan() {
    var r = S.rozmer([$('plan'), $('svetlo')], $('sito')), g = $('plan').getContext('2d'); W = r[0]; H = r[1];
    g.fillStyle = 'rgb(82,35,28)';
    for (var i = 0; i < S.PASOV; i++) S.pas(i, W, H, 0).forEach(function (p) { g.fillRect(Math.round(p[0] - 0.5), Math.round(p[1] - 1), 1, 2); });
  }
  window.addEventListener('resize', kresliPlan); kresliPlan();
  function rozsviet(m) {
    if (!(m.pas >= 0 && m.pas < S.PASOV && m.pas % 1 === 0)) return;
    zhasni(); var t = performance.now(); tony.push({ pas: m.pas, f: S.farby(+m.f || 0), od: t, do: drzi && m.k === k ? null : t, z: 0 }); // odpoveď mohla prísť až po pustení
    if (!bezi) { bezi = true; requestAnimationFrame(svieti); }
  }
  function zhasni() { tony.forEach(function (t) { if (t.do === null) t.do = performance.now(); }); }
  function svieti(cas) { // kreslí sa len vtedy, keď niečo svieti
    var g = $('svetlo').getContext('2d'); g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
    tony = tony.filter(function (t) { return S.usek(t, cas, S.HORE)[0] < 1; });
    tony.forEach(function (t) {
      t.z += ((t.do === null ? v / 3 : 0) - t.z) * (t.do === null ? 0.2 : 0.04);
      var u = S.usek(t, cas, S.HORE), od = Math.floor(u[0] * S.N), po = Math.max(-1, Math.min(S.N, Math.floor(u[1] * S.N))), b = S.pas(t.pas, W, H, t.z).slice(od, po + 1);
      [[7, 0, 0.4], [3.4, 0.4, 0.6]].forEach(function (c) { // svetlo okolo: sirka, kolko bielej, sila; po kúskoch jednej farby
        g.lineWidth = c[0]; g.globalAlpha = c[2];
        for (var j = 0, q; j < b.length - 1; j = q) {
          g.beginPath(); g.lineTo(b[j][0], b[j][1]);
          for (q = j; q < b.length - 1 && t.f.ziara[od + q] === t.f.ziara[od + j]; q++) g.lineTo(b[q + 1][0], b[q + 1][1]);
          g.strokeStyle = 'rgb(' + S.doBiela(S.PALETA[t.f.ziara[od + j]], c[1]) + ')'; g.stroke();
        }
      });
      g.globalAlpha = 1; b.forEach(function (p, j) { g.fillStyle = S.iskri(od + j, cas) ? '#fff' : SVETLE[t.f.pixely[od + j]]; g.fillRect(Math.round(p[0] - 1), Math.round(p[1] - 1), 2, 2); });
    });
    bezi = tony.length > 0; if (bezi) requestAnimationFrame(svieti);
  }

  // ---------- Hadica visí zhora, v strede sa zatočí do slučky (gombík) a padá ďalej ----------
  function kresli() {
    var W = window.innerWidth, vyska = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2), box = $('hadica'), b = [], i, u, a, r;
    var cx = W / 2, R = Math.min(W * 0.34, vyska * 0.32, 190), kraj = Math.min(W * 0.9, cx + R * 1.18);
    // kresba je vyššia ako displej o dráhu na oboch stranách, posúva sa celá naraz (stíha to aj slabý mobil)
    draha = Math.max(40, vyska / 2 - R - 100); var H = vyska + 2 * draha, cy = H / 2;
    for (i = 0; i <= 26; i++) { u = i / 26; b.push([kraj + (cx + R - kraj) * u * u * (3 - 2 * u) + Math.sin(u * cy / 46) * 4 * (1 - u), -30 + (cy + 30) * u]); }
    for (i = 1; i <= 72; i++) { a = i / 72 * Math.PI * 2; r = R - Math.sin(a / 2) * R * 0.04; b.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    for (i = 1; i <= 26; i++) { u = i / 26; b.push([cx + R + (kraj - cx - R) * u * u * (3 - 2 * u) + Math.sin(u * cy / 46) * 4 * u, cy + (H - cy + 30) * u]); }
    box.style.top = -draha + 'px'; posunNa(poloha); box.textContent = '';
    [['74,30,24', 0, '255,150,125', 0.12], ['232,57,31', 1, '255,170,150', 0.9], ['255,255,255', 0.5, '255,255,255', 1]].forEach(function (v) {
      var c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W * dpr; c.height = H * dpr; c.style.width = W + 'px'; c.style.height = H + 'px';
      g.scale(dpr, dpr); g.lineCap = g.lineJoin = 'round';
      function ciara(sirka, farba) { g.beginPath(); b.forEach(function (p) { g.lineTo(p[0], p[1]); }); g.lineWidth = sirka; g.strokeStyle = farba; g.stroke(); }
      if (!v[1]) { g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); } // tmavý stred, aby sa text čítal aj cez pozadie
      if (v[1]) { ciara(54, 'rgba(' + v[0] + ',' + 0.1 * v[1] + ')'); ciara(30, 'rgba(' + v[0] + ',' + 0.2 * v[1] + ')'); }
      ciara(v[1] === 0.5 ? 9 : 15, 'rgb(' + v[0] + ')'); ciara(5, 'rgba(' + v[2] + ',' + v[3] + ')'); box.appendChild(c);
    });
  }
  window.addEventListener('resize', kresli); kresli();

  // ---------- Spojenie ----------
  if (kod) {
    sp = window.unitySpojenie({ kod: kod, plato: false, id: id,
      stav: function (ano) { spojene = ano; if (ano) { bolo = true; som(); } else vsetkoPust(); popis(); },
      sprava: function (m) {
        if (m.t === 'kto') setTimeout(som, Math.random() * 400);
        else if (m.t === 'ludi') ludi = +m.ludi || 0;
        else if (m.id === id && m.t === 'plno') plno = true;
        else if (m.id === id && m.t === 'vitaj') { plno = false; vitany = Date.now(); ludi = +m.ludi || 0; }
        else if (m.id === id && m.t === 'pas') rozsviet(m);
        popis();
      } });
    setInterval(function () { som(); popis(); }, 4000);
  }
  popis();
})();
