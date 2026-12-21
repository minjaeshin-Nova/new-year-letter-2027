// Pages URL을 헤드리스 Chrome(CDP)으로 열어 폼 작성→제출→완료 화면까지 확인. 실행: node scripts/e2e_pages.mjs <url> <chrome 프로필 폴더>
import { spawn } from 'node:child_process';
const [url, profile] = process.argv.slice(2);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--disable-gpu', `--user-data-dir=${profile}`, '--remote-debugging-port=9333', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise(r => setTimeout(r, ms));
let ws;
for (let i = 0; i < 30 && !ws; i++) { await wait(300); try { const t = await (await fetch('http://127.0.0.1:9333/json')).json(); const p = t.find(x => x.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {} }
await new Promise(r => ws.onopen = r);
let id = 0; const pending = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending[d.id]) { pending[d.id](d.result); delete pending[d.id]; } };
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
try {
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url });
  await wait(5000);
  console.log('마감 안내:', await ev(`document.getElementById('deadline').textContent`));
  await ev(`(()=>{const s=(i,v)=>{document.getElementById(i).value=v};s('name','테스트 페이지');s('postal','03154');s('address','서울 종로구 종로 1');s('detail','2층');s('note','테스트');document.getElementById('consent').checked=true;})()`);
  await ev(`document.getElementById('start').click()`);
  await wait(1000);
  await ev(`document.getElementById('submit').click()`);
  for (let i = 0; i < 20; i++) { await wait(1000); const st = await ev(`JSON.stringify({done:!document.getElementById('done').hidden, err:document.getElementById('error').hidden?'':document.getElementById('error').textContent})`); const o = JSON.parse(st); if (o.done || o.err) { console.log('결과:', st); break; } }
  console.log('가로 넘침(px):', await ev(`document.documentElement.scrollWidth - window.innerWidth`));
} finally { ws.close(); chrome.kill(); }
