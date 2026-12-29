// SCÉNA: tvar 30 pásov, spoločný pre plátno (platno.js) aj pozadie na mobile (m/mobil.js), aby bolo na oboch to isté.
// Stará syntax (ES2015), beží aj na starších telefónoch.
window.UNITY_SCENA = (function () {
  'use strict';
  var PASOV = 30, N = 120, HORE = 1100; // N = bodov na páse, HORE = ms, kým svetlo vybehne pásom

  // Pás i na obraze W × H, zľava doprava. Všetky vychádzajú z jedného bodu dole v strede. z = ohyb za gombíkom, -1 až 1. Bod 0 = pri pódiu, bod N = koniec.
  function pas(i, W, H, z) {
    var s = i / (PASOV - 1) * 2 - 1, d = Math.abs(s), kratsi = [0, 0.2, 0.09, 0.3][i % 4] * (1 - 0.55 * d); // susedné pásy sú rôzne dlhé, konce sa neprekrývajú
    var X = (0.5 + s * 0.37) * W, Y = Math.max(0.03, 0.07 + 0.68 * Math.pow(d, 1.6) + kratsi - z * 0.13) * H, sx = W * 0.5, sy = H - 1;
    var ax = W * (0.5 + s * 0.19), ay = H * 0.74, bx = X + (W * 0.5 - X) * 0.35, by = Y + (H - Y) * 0.22, b = [];
    for (var j = 0; j <= N; j++) {
      var u = j / N, v = 1 - u, vlna = Math.sin(u * 16 + i * 0.35) * W * (0.005 + 0.009 * Math.abs(z)) * Math.sin(u * Math.PI);
      b.push([v * v * v * sx + 3 * v * v * u * ax + 3 * v * u * u * bx + u * u * u * X + vlna, v * v * v * sy + 3 * v * v * u * ay + 3 * v * u * u * by + u * u * u * Y]);
    }
    return b;
  }

  // Kde je tón práve rozsvietený: 0 = začiatok pásu, 1 = koniec. Krátke ťuknutie je krátky pulz, držanie súvislé svetlo.
  function usek(t, cas, dlzka) {
    var koniec = t.do === null ? cas : Math.max(t.do, t.od + 170);
    return [Math.max(0, (cas - koniec) / dlzka), (cas - t.od) / dlzka];
  }

  // Obraz má pár stoviek pixelov na šírku, prehliadač ich zväčší. sito je čierna mriežka medzi nimi, spolu to vyzerá ako LED stena.
  function rozmer(platna, sito) {
    var w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
    var bod = Math.max(3, Math.round(w * dpr / (w > h ? 240 : 110))) / dpr, m = Math.max(1, Math.round(bod * dpr * 0.2)) / dpr; // bod = celý počet pixelov displeja
    var W = Math.ceil(w / bod), H = Math.ceil(h / bod);
    platna.forEach(function (c) { c.width = W; c.height = H; c.style.width = W * bod + 'px'; c.style.height = H * bod + 'px'; });
    sito.style.background = 'linear-gradient(90deg,transparent ' + (bod - m) + 'px,#000 0) 0 0/' + bod + 'px 100%,linear-gradient(transparent ' + (bod - m) + 'px,#000 0) 0 0/100% ' + bod + 'px';
    return [W, H];
  }

  // Náhodný voľný pás. kedy[i]: 0 = voľný, čas = pustený, ale svetlo ešte dobieha, Infinity = niekto ho drží.
  // Keď voľný nie je, vyhrá najdávnejšie pustený. O držaný sa ľudia delia, až keď niekto drží všetky. nie = posledný pás toho istého človeka.
  function volnyPas(kedy, nie, moze) {
    var iba = moze.filter(function (p) { return p !== nie; }), najmenej = Math.min.apply(null, iba.map(function (p) { return kedy[p]; }));
    var volne = iba.filter(function (p) { return kedy[p] === najmenej; });
    return volne[Math.floor(Math.random() * volne.length)];
  }

  // Farby pásu z jedného náhodného čísla, takže mobil rozsvieti presne tie isté pixely ako plátno.
  // Pás prechádza pixel po pixeli z jednej farby do druhej, každý ôsmy pixel je z celej palety. ziara = farba svetla okolo.
  var PALETA = [[255, 45, 30], [255, 120, 0], [255, 205, 30], [40, 225, 95], [0, 205, 255], [45, 90, 255], [150, 60, 255], [255, 45, 165]];
  function farby(cislo) {
    var P = PALETA.length, x = cislo | 0, pixely = [], ziara = [], a, b, j, u, m, okolo;
    function r() { x = x + 0x6D2B79F5 | 0; var t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    a = Math.floor(r() * P); b = (a + 1 + Math.floor(r() * (P - 1))) % P;
    for (j = 0; j <= N; j++) {
      u = j / N; m = u * u * (3 - 2 * u); // m = koľko je tu už druhej farby
      if (j % 6 === 0) okolo = r() < m ? b : a;
      pixely.push(r() < 0.125 ? Math.floor(r() * P) : r() < m ? b : a); ziara.push(okolo);
    }
    return { pixely: pixely, ziara: ziara };
  }
  function doBiela(c, kolko) { return c.map(function (x) { return Math.round(x + (255 - x) * kolko); }); }
  function iskri(j, cas) { return (j * 37 + Math.floor(cas / 120) * 13) % 7 === 0; } // ktoré pixely tónu sú práve biele

  return { PALETA: PALETA, farby: farby, doBiela: doBiela, iskri: iskri, PASOV: PASOV, N: N, HORE: HORE, pas: pas, usek: usek, rozmer: rozmer, volnyPas: volnyPas };
})();
