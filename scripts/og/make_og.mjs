// og-card.html → docs/og-image.png(1200×630). 실행: PW=<playwright 패키지 경로> node scripts/og/make_og.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const here = dirname(fileURLToPath(import.meta.url));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.goto('file://' + join(here, 'og-card.html'), { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
console.log('Gaegu 로드:', await p.evaluate(() => document.fonts.check('700 92px Gaegu')));
await p.screenshot({ path: join(here, '../../docs/og-image.png') });
await b.close();
