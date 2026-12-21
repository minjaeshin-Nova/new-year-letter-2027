// Code.gs를 Apps Script 서비스 흉내(mock)로 돌려 보는 로컬 검사. 실행: node scripts/test_code_gs.js
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
const src = fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8');

function makeSheet(name) {
  const cells = {}; // "r,c" -> value
  const s = {
    name, cells, hidden: [],
    getLastRow() { let m = 0; for (const k in cells) { const r = +k.split(',')[0]; if (cells[k] !== '' && r > m) m = r; } return m; },
    getMaxRows() { return 1000; },
    setName(n) { s.name = n; return s; },
    setFrozenRows() {}, hideColumns(c) { s.hidden.push(c); },
    getRange(r, c, nr = 1, nc = 1) {
      const rg = {
        setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { cells[(r + i) + ',' + (c + j)] = x; })); return rg; },
        getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(cells[(r + i) + ',' + (c + j)] ?? ''); out.push(row); } return out; },
        setFontWeight() { return rg; }, setNumberFormat() { return rg; }, setDataValidation() { return rg; },
      };
      return rg;
    },
  };
  return s;
}
const sheets = [makeSheet('시트1')];
const ss = {
  setSpreadsheetTimeZone() {},
  getSheets: () => sheets,
  getSheetByName: (n) => sheets.find(s => s.name === n) || null,
  insertSheet: (n) => { const s = makeSheet(n); sheets.push(s); return s; },
};
const ctx = {
  console,
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, newDataValidation: () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; } },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType() { return this; }, text: t }) },
  Utilities: { DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
    computeDigest: (_a, s) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)) },
  Date, JSON, Math, Number, isNaN,
};
vm.createContext(ctx); vm.runInContext(src, ctx);
ctx.setup();

const post = (b) => JSON.parse(ctx.doPost({ postData: { contents: typeof b === 'string' ? b : JSON.stringify(b) } }).text);
const base = { name: '테스트 홍길동', postal_code: '06236', address: '서울 강남구 테헤란로 1', address_detail: '101호', phone: '010-1234-5678', note: '=HYPERLINK("x")', consent: true, website: '', elapsed_ms: 5000 };
const apps = ss.getSheetByName('신청'), conf = ss.getSheetByName('설정');
let pass = 0, fail = 0;
function check(label, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : `  got=${JSON.stringify(got)} want=${JSON.stringify(want)}`)); }
const code = (r) => r.ok ? 'ok' : r.code;

check('시트 이름·머리글', [apps.name, apps.getRange(1, 1, 1, 9).getValues()[0].join(',')], ['신청', '접수시각,이름,우편번호,주소,상세주소,연락처,메모,상태,중복키']);
check('설정 시트 3항목', conf.getLastRow(), 4);
check('doGet 열림', JSON.parse(ctx.doGet().text).open, true);
check('doGet 응답 키(개인정보 없음)', Object.keys(JSON.parse(ctx.doGet().text)).sort(), ['closeAt', 'open', 'reason']);
check('정상 제출', code(post(base)), 'ok');
check('행 1개 저장', apps.getLastRow(), 2);
const row = apps.getRange(2, 1, 1, 9).getValues()[0];
check('우편번호 앞자리 0 유지', row[2], '06236');
check('메모 수식 무력화', row[6], `'=HYPERLINK("x")`);
check('상태 기본값', row[7], '접수');
check('중복키 k 접두', /^k[0-9a-f]{64}$/.test(row[8]), true);
check('중복(공백·대소문자만 다름)', code(post({ ...base, name: ' 테스트  홍길동 ', address_detail: '101 호' })), 'duplicate');
check('필수 누락', code(post({ ...base, address_detail: '  ' })), 'required');
check('동의 안 함', code(post({ ...base, consent: 'true' })), 'required');
check('우편번호 형식', code(post({ ...base, name: 'b', postal_code: '1234' })), 'postal');
check('연락처 형식', code(post({ ...base, name: 'c', phone: 'abc' })), 'phone');
check('honeypot → 조용한 성공', code(post({ ...base, name: 'bot', website: 'http://spam' })), 'ok');
check('honeypot 저장 안 됨', apps.getLastRow(), 2);
check('너무 빠른 제출', code(post({ ...base, name: 'd', elapsed_ms: 500 })), 'too_fast');
check('elapsed 누락', code(post({ ...base, name: 'e', elapsed_ms: undefined })), 'too_fast');
check('깨진 JSON', code(post('{nope')), 'invalid');
check('연락처 비움 허용', code(post({ ...base, name: 'f', phone: '' })), 'ok');
// 최대건수 2로 → 마감
conf.getRange(3, 2).setValues([[2]]);
check('최대건수 도달 → closed', code(post({ ...base, name: 'g' })), 'closed');
check('doGet full', JSON.parse(ctx.doGet().text).reason, 'full');
conf.getRange(3, 2).setValues([[300]]);
conf.getRange(2, 2).setValues([[new Date('2020-01-01T00:00:00+09:00')]]);
check('마감일 지남 → closed', code(post({ ...base, name: 'h' })), 'closed');
check('doGet deadline', JSON.parse(ctx.doGet().text).reason, 'deadline');
conf.getRange(2, 2).setValues([['2099-01-01 00:00']]);
check('문자열 마감일도 해석', code(post({ ...base, name: 'i' })), 'ok');
console.log(`\n${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
