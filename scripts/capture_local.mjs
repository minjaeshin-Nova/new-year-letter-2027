// 로컬 페이지를 헤드리스 Chrome(CDP)으로 열어 단계별 화면을 캡처하고 가로 넘침을 잰다.
// 제출(POST)은 가짜 응답으로 바꿔 시트에 쓰지 않는다(GET 마감 조회만 실제 서버).
// 실행: node scripts/capture_local.mjs <url> <출력 폴더> <chrome 프로필 폴더>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const [url, outDir, profile] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--disable-gpu', `--user-data-dir=${profile}`, '--remote-debugging-port=9334', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise(r => setTimeout(r, ms));
let ws;
for (let i = 0; i < 30 && !ws; i++) { await wait(300); try { const t = await (await fetch('http://127.0.0.1:9334/json')).json(); const p = t.find(x => x.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {} }
await new Promise(r => ws.onopen = r);
let id = 0; const pending = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending[d.id]) { pending[d.id](d.result ?? d.error); delete pending[d.id]; } };
const send = (method, params = {}) => new Promise(r => { pending[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (name, w) => {
  const h = await ev('document.documentElement.scrollHeight');
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(r.data, 'base64'));
  const over = await ev('document.documentElement.scrollWidth - window.innerWidth');
  console.log(`${name}: 높이 ${h}px, 가로 넘침 ${over}px`);
};
// 고정 층(하단 바·접어 넣기 연출)은 보이는 화면만 찍는다.
const view = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(r.data, 'base64'));
};
const stub = `(() => { const real = window.fetch; window.fetch = (u, o) => (o && o.method === 'POST') ? new Promise(r => setTimeout(() => r(new Response(JSON.stringify({ ok: true }))), 300)) : real(u, o); })();`;
try {
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: stub });
  for (const [w, h, mobile] of [[390, 844, true], [1280, 800, false]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await send('Page.navigate', { url });
    await wait(3500);
    console.log(`[${w}] 마감 안내: ${await ev(`document.getElementById('deadline').textContent`)}`);
    await shot(`${w}-1-intro`, w);
    await ev(`document.getElementById('start').click()`); await wait(700);
    await ev(`document.getElementById('submit').click()`); await wait(500);
    console.log(`[${w}] 빈칸 오류: ${await ev(`document.getElementById('error').textContent`)} / 빨간 칸 ${await ev(`document.querySelectorAll('.is-empty').length`)}개`);
    await shot(`${w}-2-form-empty`, w);
    await ev(`(()=>{const s=(i,v)=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input'))};s('name','테스트 화면');s('postal','03154');s('address','서울 종로구 종로 1');s('detail','2층');s('note','같이 본 첫눈');document.getElementById('consent').checked=true;})()`);
    await wait(600);
    await shot(`${w}-2-form-filled`, w);
    // 저장 성공(가짜 응답 0.3초) 뒤 마무리 연출 ①~⑤를 화면 단위로 찍는다.
    await ev(`document.getElementById('submit').click()`);
    let t = 0;
    for (const [ms, tag] of [[900, '1-gather'], [1700, '2-fold'], [2300, '2b-folded'], [3100, '3-in'], [3700, '4-closed'], [4100, '4b-flip'], [5000, '5-stamp'], [6000, '5-done']]) {
      await wait(ms - t); t = ms;
      await view(`${w}-fx-${tag}`);
    }
    console.log(`[${w}] 연출 뒤 겹층 숨김: ${await ev(`document.getElementById('fx').hidden`)} · 소인 ${await ev(`document.querySelector('#done .postmark').className.baseVal`)}`);
    console.log(`[${w}] 완료 화면: ${await ev(`!document.getElementById('done').hidden`)} · 이름 ${await ev(`document.getElementById('done-name').textContent`)} · 우편번호 ${await ev(`[...document.querySelectorAll('#done-postal .pbox')].map(b=>b.textContent).join('')`)}`);
    await shot(`${w}-3-done`, w);
  }
} finally { ws.close(); chrome.kill(); }
