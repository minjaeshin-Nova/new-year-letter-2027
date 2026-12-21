// 실사이트 Playwright 검수. 실행: PW=<playwright 패키지 경로> node scripts/qa_playwright.mjs <url> <캡처 폴더> [submit]
// submit을 붙이면 390 모바일에서 실제 제출 1건(이름 「테스트 페이지」)을 한다 → 시트에서 그 행을 지울 것.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const [url, out, submitFlag] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const browser = await chromium.launch();
try {
  for (const vp of [{ w: 390, h: 844, mobile: true }, { w: 1280, h: 800, mobile: false }]) {
    const tag = `[${vp.w}]`;
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: vp.mobile, hasTouch: vp.mobile, locale: 'ko-KR' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(url, { waitUntil: 'networkidle' });

    // 1단계
    await page.locator('#deadline').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    const dl = await page.locator('#deadline').textContent();
    check(`${tag} 마감 안내 표시`, /12월 26일\(토\)까지 받아요/.test(dl || ''), dl);
    check(`${tag} 글꼴 Gaegu 로드`, await page.evaluate(() => document.fonts.check('700 50px Gaegu')));
    check(`${tag} 낙서·얼굴 이미지 5개 로드`, await page.evaluate(() => [...document.querySelectorAll('.scene img')].every(i => i.complete && i.naturalWidth > 0)));
    const o1 = await page.evaluate(() => [...document.querySelectorAll('.faces img')].map(i => +getComputedStyle(i).opacity.slice(0, 4)));
    await page.waitForTimeout(1700);
    const o2 = await page.evaluate(() => [...document.querySelectorAll('.faces img')].map(i => +getComputedStyle(i).opacity.slice(0, 4)));
    check(`${tag} 친구 얼굴 교차(1.7초 사이 투명도 변화)`, JSON.stringify(o1) !== JSON.stringify(o2), `${o1} → ${o2}`);
    check(`${tag} 1단계 가로 넘침 0`, (await overflow(page)) === 0);
    await page.screenshot({ path: `${out}/${vp.w}-1-intro.png`, fullPage: true });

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
    await page.waitForTimeout(500);

    // 빈칸 제출
    await page.getByRole('button', { name: '주소 보내기' }).click();
    await page.waitForTimeout(400);
    const err = await page.locator('#error').textContent();
    check(`${tag} 빈칸 제출 → 오류·빨간 칸 5개·첫 칸 포커스`, (await page.locator('.is-empty').count()) === 5 && /비어 있는 칸/.test(err) && await page.evaluate(() => document.activeElement?.id === 'name'), err);
    await page.screenshot({ path: `${out}/${vp.w}-2-empty.png`, fullPage: true });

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
    await page.locator('#consent').focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(350);
    check(`${tag} 동의: 키보드 스페이스로 체크·체크 표시 그려짐`, await page.locator('#consent').isChecked() && await page.evaluate(() => getComputedStyle(document.querySelector('.check path')).strokeDashoffset === '0px'));
    check(`${tag} 2단계 가로 넘침 0`, (await overflow(page)) === 0);
    await page.screenshot({ path: `${out}/${vp.w}-2-filled.png`, fullPage: true });

    if (vp.w === 390 && submitFlag === 'submit') {
      await page.getByRole('button', { name: '주소 보내기' }).click();
      const stamped = await page.locator('#envelope .postmark.stamping').waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
      if (stamped) await page.screenshot({ path: `${out}/390-2-stamping.png` });
      check(`${tag} 실제 제출 → 소인 찍힘`, stamped, stamped ? '' : await page.locator('#error').textContent());
      await page.locator('#done').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
      const name = await page.locator('#done-name').textContent();
      const pc = await page.evaluate(() => [...document.querySelectorAll('#done-postal .pbox')].map(b => b.textContent).join(''));
      check(`${tag} 완료 화면·이름·우편번호`, await page.locator('#done').isVisible() && name === '테스트 페이지 님' && pc === '03154', `${name} ${pc}`);
      check(`${tag} 3단계 가로 넘침 0`, (await overflow(page)) === 0);
      await page.screenshot({ path: `${out}/390-3-done.png`, fullPage: true });
    }
    check(`${tag} 콘솔 오류 0`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 동작 줄이기
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  const op = await page.evaluate(() => [...document.querySelectorAll('.faces img')].map(i => getComputedStyle(i).opacity + '/' + getComputedStyle(i).animationName));
  check('[동작 줄이기] 첫 얼굴만 보이고 애니메이션 없음', op[0].startsWith('1/') && op.slice(1).every(s => s.startsWith('0/')) && op.every(s => s.endsWith('/none')), op.join(', '));
  await ctx.close();
} finally {
  await browser.close();
}
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
