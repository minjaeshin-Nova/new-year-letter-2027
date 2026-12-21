// 2027 새해 편지 신청 - 구글 시트 저장용 Apps Script. 설치 순서는 README 참고.
// 신청 내용은 로그에 남기지 않고, doGet은 신청 데이터를 돌려주지 않는다.

var SHEET_APPS = '신청';
var SHEET_CONF = '설정';
var HEADERS = ['접수시각', '이름', '우편번호', '주소', '상세주소', '연락처', '메모', '상태', '중복키'];
var COL = { postal: 3, phone: 6, status: 8, key: 9 };
var STATUS = ['접수', '발송완료'];
var CONF_DEFAULTS = [
  ['마감일시', new Date('2026-12-26T23:59:00+09:00'), '이 시각이 지나면 신청을 받지 않음'],
  ['최대건수', 300, '이 건수가 차면 신청을 받지 않음'],
  ['최소작성초', 3, '페이지를 연 뒤 이 시간 안에 제출하면 거부(자동 제출 방지)'],
];
var LIMITS = { name: 60, postal_code: 5, address: 200, address_detail: 200, phone: 30, note: 500 };

/* ---------- 웹 앱 ---------- */

function doGet() {
  var conf = getConf_();
  var state = openState_(conf, countRows_());
  return json_({ open: state.open, reason: state.reason, closeAt: conf.closeAt ? conf.closeAt.toISOString() : null });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return fail_('invalid', '요청을 읽지 못했어요. 새로고침 뒤 다시 시도해 주세요.');
  }

  // 숨김 필드에 값이 있으면 자동 제출로 보고 저장 없이 성공처럼 응답
  if (clean_(body.website, 200)) return json_({ ok: true });

  var conf = getConf_();
  var elapsed = Number(body.elapsed_ms);
  if (!(elapsed >= conf.minSeconds * 1000)) {
    return fail_('too_fast', '조금만 천천히 확인한 뒤 다시 눌러 주세요.');
  }

  var v = {
    name: clean_(body.name, LIMITS.name),
    postal_code: clean_(body.postal_code, 10).replace(/\s/g, ''),
    address: clean_(body.address, LIMITS.address),
    address_detail: clean_(body.address_detail, LIMITS.address_detail),
    phone: clean_(body.phone, LIMITS.phone),
    note: clean_(body.note, LIMITS.note),
  };
  if (!v.name || !v.postal_code || !v.address || !v.address_detail || body.consent !== true) {
    return fail_('required', '필수 항목과 개인정보 수집 동의를 확인해 주세요.');
  }
  if (!/^\d{5}$/.test(v.postal_code)) {
    return fail_('postal', '우편번호는 숫자 5자리예요. 주소 찾기로 넣어 주세요.');
  }
  if (v.phone && !/^[0-9+\-() ]{8,30}$/.test(v.phone)) {
    return fail_('phone', '연락처는 숫자와 - 만 써 주세요.');
  }

  var key = dedupeKey_(v);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return fail_('busy', '신청이 몰리고 있어요. 잠시 뒤 다시 시도해 주세요.');
  try {
    var sheet = appsSheet_();
    var n = countRows_();
    var state = openState_(conf, n);
    if (!state.open) return fail_('closed', '신청이 마감됐어요.');

    if (n > 0) {
      var keys = sheet.getRange(2, COL.key, n, 1).getValues();
      for (var i = 0; i < keys.length; i++) {
        if (keys[i][0] === key) {
          return fail_('duplicate', '같은 이름과 주소로 이미 신청돼 있어요. 고칠 내용이 있으면 링크를 보낸 사람에게 알려 주세요.');
        }
      }
    }

    var row = sheet.getLastRow() + 1;
    sheet.getRange(row, COL.postal).setNumberFormat('@');
    sheet.getRange(row, COL.phone).setNumberFormat('@');
    sheet.getRange(row, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    sheet.getRange(row, 1, 1, HEADERS.length).setValues([[
      new Date(),
      safe_(v.name),
      v.postal_code,
      safe_(v.address),
      safe_(v.address_detail),
      v.phone,
      safe_(v.note),
      STATUS[0],
      key,
    ]]);
    return json_({ ok: true });
  } catch (err) {
    console.error('신청 저장 실패: ' + (err && err.name)); // 신청 내용은 남기지 않음
    return fail_('server', '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 시트 준비 ---------- */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('새해 편지')
    .addItem('초기 설정(처음 한 번)', 'setup')
    .addToUi();
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Seoul');

  var apps = ss.getSheetByName(SHEET_APPS);
  if (!apps) {
    var first = ss.getSheets()[0];
    apps = (ss.getSheets().length === 1 && first.getLastRow() === 0) ? first.setName(SHEET_APPS) : ss.insertSheet(SHEET_APPS);
  }
  apps.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  apps.setFrozenRows(1);
  apps.getRange(2, COL.postal, apps.getMaxRows() - 1, 1).setNumberFormat('@');
  apps.getRange(2, COL.phone, apps.getMaxRows() - 1, 1).setNumberFormat('@');
  apps.getRange(2, COL.status, apps.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUS, true).setAllowInvalid(false).build()
  );
  apps.hideColumns(COL.key);

  var conf = ss.getSheetByName(SHEET_CONF) || ss.insertSheet(SHEET_CONF);
  if (conf.getLastRow() < 2) {
    conf.getRange(1, 1, 1, 3).setValues([['항목', '값', '설명']]).setFontWeight('bold');
    conf.getRange(2, 1, CONF_DEFAULTS.length, 3).setValues(CONF_DEFAULTS);
    conf.getRange(2, 2).setNumberFormat('yyyy-mm-dd hh:mm');
    conf.setFrozenRows(1);
  }
}

/* ---------- 내부 함수 ---------- */

function appsSheet_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_APPS);
  if (!sheet) throw new Error('setup 먼저 실행');
  return sheet;
}

function countRows_() {
  return Math.max(appsSheet_().getLastRow() - 1, 0);
}

function getConf_() {
  var out = { closeAt: CONF_DEFAULTS[0][1], maxRows: CONF_DEFAULTS[1][1], minSeconds: CONF_DEFAULTS[2][1] };
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_CONF);
  if (!sheet || sheet.getLastRow() < 2) return out;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  rows.forEach(function (r) {
    if (r[0] === '마감일시' && r[1] !== '') {
      var d = r[1] instanceof Date ? r[1] : new Date(r[1]);
      out.closeAt = isNaN(d.getTime()) ? null : d;
    }
    if (r[0] === '최대건수' && Number(r[1]) > 0) out.maxRows = Number(r[1]);
    if (r[0] === '최소작성초' && Number(r[1]) >= 0) out.minSeconds = Number(r[1]);
  });
  return out;
}

function openState_(conf, count) {
  if (conf.closeAt && Date.now() > conf.closeAt.getTime()) return { open: false, reason: 'deadline' };
  if (count >= conf.maxRows) return { open: false, reason: 'full' };
  return { open: true, reason: null };
}

function clean_(value, max) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
}

// 수식으로 해석될 수 있는 값은 앞에 ' 를 붙여 글자로 저장
function safe_(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function dedupeKey_(v) {
  var norm = function (s) { return s.normalize('NFC').toLowerCase().replace(/\s+/g, ''); };
  var raw = [v.name, v.postal_code, v.address, v.address_detail].map(norm).join('|');
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  // 앞에 k 를 붙여 시트가 숫자(예: 1e5…)로 해석하지 않게 함
  return 'k' + bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code, message) {
  return json_({ ok: false, code: code, error: message });
}
