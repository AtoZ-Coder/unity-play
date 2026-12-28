// Po zmene .js súborov v demo/: node demo/stamp.mjs   Nová verzia v adrese, aby si ju prehliadač stiahol znova.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
for (const page of ['index.html', 'm/index.html']) {
  const url = new URL(page, import.meta.url), html = readFileSync(url, 'utf8');
  writeFileSync(url, html.replace(/(<script src=")([^"?]+)(\?v=\w+)?"/g, (_, a, f) => `${a}${f}?v=${createHash('sha1').update(readFileSync(new URL(f, url))).digest('hex').slice(0, 8)}"`));
}
