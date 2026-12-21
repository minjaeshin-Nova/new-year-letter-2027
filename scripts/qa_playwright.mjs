// 실사이트 Playwright 검수. 실행: PW=<playwright 패키지 경로> node scripts/qa_playwright.mjs <url> <캡처 폴더> [submit]
// submit을 붙이면 390 모바일에서 실제 제출 1건(이름 「테스트 페이지」)을 한다 → 시트에서 그 행을 지울 것.
// 그 밖의 제출(1280, submit 없는 390, 동작 줄이기)은 POST를 가짜 응답({ok:true})으로 바꿔 시트에 쓰지 않는다.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const [url, out, submitFlag] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const rect = (loc) => loc.evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
const position = (loc) => loc.evaluate(e => getComputedStyle(e).position);
const stubPost = (page) => page.route(/script\.google\.com\/macros\//, r => r.request().method() === 'POST'
  ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"ok":true}' })
  : r.continue());
// #fx(접어 넣기 겹층)의 클래스 변화를 시각과 함께 기록한다.
const watchFx = (page) => page.evaluate(() => {
  window.__fx = [];
  const fx = document.getElementById('fx');
  const t0 = performance.now();
  new MutationObserver(() => window.__fx.push([Math.round(performance.now() - t0), fx.hidden ? 'hidden' : fx.className])).observe(fx, { attributes: true, attributeFilter: ['class', 'hidden'] });
});
const EXPECT_LINES = ['테스트 페이지 님', '서울 종로구 종로 1', '2층', '우편번호 03154', '테스트'];

const browser = await chromium.launch();
try {
  for (const vp of [{ w: 390, h: 844, mobile: true }, { w: 1280, h: 800, mobile: false }]) {
    const tag = `[${vp.w}]`;
    const realSubmit = vp.mobile && submitFlag === 'submit';
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.mobile, hasTouch: vp.mobile, locale: 'ko-KR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    if (!realSubmit) await stubPost(page);
    await page.goto(url, { waitUntil: 'networkidle' });

    // 1단계
    await page.locator('#deadline').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    const dl = await page.locator('#deadline').textContent();
    check(`${tag} 마감 안내 표시`, /12월 26일\(토\)까지 받아요/.test(dl || ''), dl);
    check(`${tag} 글꼴 Gaegu 로드`, await page.evaluate(() => document.fonts.check('700 50px Gaegu')));
    check(`${tag} 낙서·얼굴 이미지 5개 로드`, await page.evaluate(() => [...document.querySelectorAll('.scene img')].every(i => i.complete && i.naturalWidth > 0)));
    check(`${tag} 봉투 부품 그림 7개 로드`, await page.evaluate(() => { const a = [...document.querySelectorAll('#fx img')]; return a.length === 7 && a.every(i => i.complete && i.naturalWidth > 0); }));
    const o1 = await page.evaluate(() => [...document.querySelectorAll('.faces img')].map(i => +getComputedStyle(i).opacity.slice(0, 4)));
    await page.waitForTimeout(1700);
    const o2 = await page.evaluate(() => [...document.querySelectorAll('.faces img')].map(i => +getComputedStyle(i).opacity.slice(0, 4)));
    check(`${tag} 친구 얼굴 교차(1.7초 사이 투명도 변화)`, JSON.stringify(o1) !== JSON.stringify(o2), `${o1} → ${o2}`);
    check(`${tag} 1단계 가로 넘침 0`, (await overflow(page)) === 0);
    const introBar = page.locator('#step-intro .cta-bar');
    if (vp.mobile) {
      const r = await rect(introBar);
      const peekTop = await page.locator('.peek').evaluate(e => e.getBoundingClientRect().top);
      check(`${tag} 1단계 하단 바가 화면 아래에 고정`, (await position(introBar)) === 'fixed' && Math.abs(r.bottom - vp.h) <= 1, `bottom ${r.bottom}`);
      check(`${tag} 첫 화면 봉투가 바 위로 약 100px 보임`, Math.abs(r.top - peekTop - 100) <= 8, `${Math.round(r.top - peekTop)}px`);
    } else {
      const s = await rect(page.locator('#start'));
      const scene = await rect(page.locator('.scene'));
      check(`${tag} 1단계 고정 바 없음(본문 안 버튼)`, (await position(introBar)) === 'static' && s.bottom < scene.top);
    }
    await page.screenshot({ path: `${out}/${vp.w}-1-intro.png`, fullPage: !vp.mobile });

    // 1 → 2단계, 뒤로, 다시 앞으로
    await page.getByRole('button', { name: '주소 알려 주기' }).click();
    await page.waitForTimeout(500);
    check(`${tag} 2단계 열림·제목에 포커스`, await page.locator('#step-form').isVisible() && await page.evaluate(() => document.activeElement?.id === 'form-title'));
    await page.getByRole('button', { name: '← 처음으로' }).click();
    await page.waitForTimeout(400);
    check(`${tag} 「처음으로」로 1단계 복귀`, await page.locator('#step-intro').isVisible() && !(await page.locator('#step-form').isVisible()));
    await page.getByRole('button', { name: '주소 알려 주기' }).click();
    await page.goBack();
    await page.waitForTimeout(400);
    check(`${tag} 브라우저 뒤로 가기로 1단계 복귀`, await page.locator('#step-intro').isVisible());
    await page.getByRole('button', { name: '주소 알려 주기' }).click();
    await page.waitForTimeout(900);

    // 2단계 하단 바
    const bar = page.locator('#step-form .cta-bar');
    if (vp.mobile) {
      const a = await rect(bar);
      await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(250);
      const b = await rect(bar);
      check(`${tag} 2단계 하단 바가 화면 아래에 고정(스크롤해도 같은 자리)`, (await position(bar)) === 'fixed' && Math.abs(a.bottom - vp.h) <= 1 && Math.abs(a.top - b.top) <= 1, `${a.top} → ${b.top}`);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(250);
      const foot = (await rect(page.locator('.foot'))).bottom, c = await rect(bar);
      check(`${tag} 끝까지 내려도 마지막 내용이 바에 안 가림`, foot <= c.top + 1, `푸터 아래 ${Math.round(foot)} / 바 위 ${Math.round(c.top)}`);
      await page.locator('#name').focus(); await page.waitForTimeout(150);
      const hiddenOnFocus = !(await bar.isVisible());
      await page.locator('#name').blur(); await page.waitForTimeout(400);
      check(`${tag} 입력칸 포커스 때 바 숨김 · 블러 때 다시 보임`, hiddenOnFocus && await bar.isVisible());
    } else {
      const sub = await rect(page.locator('#submit')), env = await rect(page.locator('#envelope'));
      check(`${tag} 2단계 고정 바 없음(봉투 안 버튼)`, (await position(bar)) === 'static' && sub.top > env.top && sub.bottom < env.bottom);
    }

    // 빈칸 제출(끝까지 내린 상태에서) → 오류는 버튼 바로 위, 첫 빈칸이 보이게
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(200);
    await page.getByRole('button', { name: '주소 보내기' }).click();
    await page.waitForTimeout(900);
    const err = await page.locator('#error').textContent();
    const five = (await page.locator('.is-empty').count()) === 5 && /비어 있는 칸/.test(err);
    if (vp.mobile) {
      const e = await rect(page.locator('#error')), n = await rect(page.locator('#name')), c = await rect(bar);
      const noKeyboard = await page.evaluate(() => !document.activeElement || !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName));
      check(`${tag} 빈칸 제출 → 빨간 칸 5개·오류는 바 안 버튼 위·첫 빈칸으로 스크롤`, five && e.top >= c.top && e.bottom <= vp.h && n.top >= 0 && n.bottom <= c.top && noKeyboard, `${err} / 이름칸 ${Math.round(n.top)}~${Math.round(n.bottom)}, 바 위 ${Math.round(c.top)}`);
      await page.screenshot({ path: `${out}/${vp.w}-2-empty.png` });
    } else {
      check(`${tag} 빈칸 제출 → 오류·빨간 칸 5개·첫 칸 포커스`, five && await page.evaluate(() => document.activeElement?.id === 'name'), err);
      await page.screenshot({ path: `${out}/${vp.w}-2-empty.png`, fullPage: true });
    }

    // 주소 찾기 팝업(카카오) 열림만 확인
    const popup = await Promise.race([
      page.waitForEvent('popup', { timeout: 8000 }).then(p => ({ kind: 'popup', p })),
      page.waitForSelector('iframe[src*="postcode"]', { timeout: 8000 }).then(() => ({ kind: 'layer' })),
      page.getByRole('button', { name: '주소 찾기' }).click().then(() => new Promise(() => {})),
    ]).catch(() => null);
    check(`${tag} 주소 찾기(카카오) 열림`, !!popup, popup?.kind || '안 열림');
    if (popup?.kind === 'popup') await popup.p.close();

    // 키보드로 입력
    await page.getByLabel('받는 분 이름').fill('테스트 페이지');
    await page.locator('#address').fill('서울 종로구 종로 1');
    await page.getByLabel('상세 주소').fill('2층');
    await page.locator('#postal').focus();
    await page.keyboard.type('03154', { delay: 40 });
    await page.waitForTimeout(500);
    const boxes = await page.evaluate(() => [...document.querySelectorAll('#step-form .pbox')].map(b => b.textContent).join(''));
    check(`${tag} 우편번호 5칸에 숫자 표시`, boxes === '03154', boxes);
    await page.getByLabel('민재와 올해 가장 기억에 남는 순간').fill('테스트');
    check(`${tag} 쓴 글자는 손글씨(Gaegu)`, /Gaegu/.test(await page.locator('#name').evaluate(e => getComputedStyle(e).fontFamily)));
    check(`${tag} 빈칸 표시가 입력 뒤 사라짐`, (await page.locator('.is-empty').count()) <= 1);
    await page.locator('#note').blur(); await page.waitForTimeout(400);

    // 동의 누락(맨 위에서 제출) → 동의 칸으로 스크롤
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
    await page.getByRole('button', { name: '주소 보내기' }).click();
    await page.waitForTimeout(900);
    const cerr = await page.locator('#error').textContent();
    const cons = await rect(page.locator('label.consent'));
    const limit = vp.mobile ? (await rect(bar)).top : vp.h;
    check(`${tag} 동의 누락 → 오류·동의 칸이 보이게 스크롤`, /동의 칸에 체크/.test(cerr) && cons.top >= 0 && cons.bottom <= limit, `${cerr} / 동의 칸 ${Math.round(cons.top)}~${Math.round(cons.bottom)}`);

    await page.locator('#consent').focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(350);
    check(`${tag} 동의: 키보드 스페이스로 체크·체크 표시 그려짐`, await page.locator('#consent').isChecked() && await page.evaluate(() => getComputedStyle(document.querySelector('.check path')).strokeDashoffset === '0px'));
    check(`${tag} 2단계 가로 넘침 0`, (await overflow(page)) === 0);
    await page.screenshot({ path: `${out}/${vp.w}-2-filled.png`, fullPage: !vp.mobile });

    // 제출 → 마무리 「봉투에 담기 · 접어 넣기」
    await watchFx(page);
    await page.getByRole('button', { name: '주소 보내기' }).click();
    const shown = await page.locator('#fx').waitFor({ state: 'visible', timeout: 20000 }).then(() => true).catch(() => false);
    if (!shown) {
      check(`${tag} ${realSubmit ? '실제' : '가짜 응답'} 제출 → 접어 넣기 시작`, false, await page.locator('#error').textContent());
    } else {
      const lines = await page.evaluate(() => [...document.querySelectorAll('#fx [data-line]')].map(p => p.textContent));
      check(`${tag} ${realSubmit ? '실제' : '가짜 응답'} 제출 → ① 쓴 내용이 편지지에 모임`, JSON.stringify(lines) === JSON.stringify(EXPECT_LINES), lines.join(' / '));
      await page.waitForTimeout(700);
      if (vp.mobile) check(`${tag} ① 하단 바가 내려감`, (await rect(bar)).top >= vp.h - 1);
      await page.screenshot({ path: `${out}/${vp.w}-fx-1.png` });
      await page.waitForTimeout(1900);
      await page.screenshot({ path: `${out}/${vp.w}-fx-3.png` });
      await page.locator('#fx').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const log = await page.evaluate(() => window.__fx);
      const order = ['s1', 's2', 's2b', 's3', 's4', 's4b', 'is-out'];
      const firstAt = order.map(c => (log.find(([, cls]) => cls.split(' ').includes(c)) || [null])[0]);
      const inOrder = firstAt.every((t, i) => t !== null && (i === 0 || t >= firstAt[i - 1]));
      check(`${tag} 장면 ①→②→③→④→⑤ 순서`, inOrder, firstAt.map((t, i) => `${order[i]}@${t}`).join(' '));
      const out5 = firstAt[6] - firstAt[0];
      check(`${tag} ①~④ 약 4초 뒤 ⑤(완료 화면 소인·문구 약 1.3초)로 넘어감`, out5 >= 3900 && out5 <= 4500, `${out5}ms`);
      const done = await page.evaluate(() => ({
        stamped: document.querySelector('#done .postmark').classList.contains('stamping'),
        fxHidden: document.getElementById('fx').hidden,
        copy: getComputedStyle(document.querySelector('#done .done-copy')).opacity,
        sealing: document.body.classList.contains('is-sealing'),
      }));
      check(`${tag} ⑤ 완료 화면 앞면에 소인 · 겹층 사라짐 · 문구 보임`, done.stamped && done.fxHidden && done.copy === '1' && !done.sealing, JSON.stringify(done));
      const name = await page.locator('#done-name').textContent();
      const pc = await page.evaluate(() => [...document.querySelectorAll('#done-postal .pbox')].map(b => b.textContent).join(''));
      check(`${tag} 완료 화면·이름·우편번호`, await page.locator('#done').isVisible() && name === '테스트 페이지 님' && pc === '03154', `${name} ${pc}`);
      check(`${tag} 완료 화면 하단 바 없음`, (await page.locator('.cta-bar:visible').count()) === 0);
      check(`${tag} 3단계 가로 넘침 0`, (await overflow(page)) === 0);
      await page.screenshot({ path: `${out}/${vp.w}-3-done.png`, fullPage: true });
    }
    check(`${tag} 콘솔 오류 0`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 동작 줄이기: 얼굴 교차 없음, 제출(가짜 응답)하면 연출 없이 바로 완료
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await stubPost(page);
  await page.goto(url, { waitUntil: 'networkidle' });
  const op = await page.evaluate(() => [...document.querySelectorAll('.faces img')].map(i => getComputedStyle(i).opacity + '/' + getComputedStyle(i).animationName));
  check('[동작 줄이기] 첫 얼굴만 보이고 애니메이션 없음', op[0].startsWith('1/') && op.slice(1).every(s => s.startsWith('0/')) && op.every(s => s.endsWith('/none')), op.join(', '));
  await page.getByRole('button', { name: '주소 알려 주기' }).click();
  await page.evaluate(() => { const s = (i, v) => { document.getElementById(i).value = v; }; s('name', '테스트 페이지'); s('address', '서울 종로구 종로 1'); s('detail', '2층'); s('postal', '03154'); s('note', '테스트'); document.getElementById('consent').checked = true; });
  await watchFx(page);
  await page.getByRole('button', { name: '주소 보내기' }).click();
  await page.locator('#done').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  const rm = await page.evaluate(() => ({ log: window.__fx.length, on: document.querySelector('#done .postmark').classList.contains('is-on'), done: !document.getElementById('done').hidden }));
  check('[동작 줄이기] 접어 넣기 없이 바로 완료(소인 찍힌 상태)', rm.done && rm.on && rm.log === 0, JSON.stringify(rm));
  await ctx.close();
} finally {
  await browser.close();
}
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
