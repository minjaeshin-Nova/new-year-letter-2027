(function () {
  "use strict";

  var ENDPOINT = (window.NYL_CONFIG && window.NYL_CONFIG.APPS_SCRIPT_URL) || "";
  var loadedAt = Date.now();
  var $ = function (id) { return document.getElementById(id); };
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var form = $("form");
  var errorBox = $("error");
  var submitBtn = $("submit");
  var SUBMIT_LABEL = submitBtn.textContent;

  // 서버(Code.gs) 문구를 다시 배포하지 않고 화면 문구만 맞춘다.
  var MESSAGES = {
    too_fast: "방금 한 번 보냈어요. 잠시 뒤 다시 눌러 주세요.",
    duplicate: "이 이름과 주소로 이미 받았어요. 고칠 게 있으면 민재에게 알려 주세요.",
    required: "비어 있는 칸이 있어요. 빨간 밑줄 칸을 채워 주세요.",
  };

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = !msg;
  }

  // ---------- 단계 전환 ----------
  var steps = { intro: $("step-intro"), form: $("step-form"), done: $("done") };

  function go(name, anim, focusId) {
    Object.keys(steps).forEach(function (k) { steps[k].hidden = k !== name; });
    var el = steps[name];
    el.classList.remove("enter-up", "enter-down", "enter-fade");
    if (anim && !reduceMotion) { void el.offsetWidth; el.classList.add(anim); }
    window.scrollTo(0, 0);
    if (focusId) $(focusId).focus({ preventScroll: true });
  }

  $("start").addEventListener("click", function () {
    history.pushState({ step: "form" }, "");
    go("form", "enter-up", "form-title");
  });
  $("back").addEventListener("click", function () { history.back(); });
  window.addEventListener("popstate", function () {
    if (!steps.done.hidden) return;          // 완료 뒤에는 그대로 둔다
    go("intro", "enter-down", "start");
  });

  function showClosed() {
    go("intro");
    $("start").hidden = true;
    $("deadline").hidden = true;
    $("closed").hidden = false;
  }

  function formatDeadline(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    var days = ["일", "월", "화", "수", "목", "금", "토"];
    var kst = new Date(d.getTime() + 9 * 3600 * 1000); // 받는 사람 기기 시간대와 무관하게 한국 시각으로 표시
    return (kst.getUTCMonth() + 1) + "월 " + kst.getUTCDate() + "일(" + days[kst.getUTCDay()] + ")";
  }

  // 마감 여부 확인. 실패해도 폼은 열어 두고, 최종 판단은 서버가 한다.
  if (ENDPOINT) {
    fetch(ENDPOINT, { method: "GET" })
      .then(function (r) { return r.json(); })
      .then(function (s) {
        if (s && s.open === false) { showClosed(); return; }
        if (s && s.closeAt) {
          var text = formatDeadline(s.closeAt);
          if (text) {
            $("deadline").textContent = "신청은 " + text + "까지 받아요.";
            $("deadline").hidden = false;
            document.querySelector(".scribble").classList.add("is-drawn");
          }
        }
      })
      .catch(function () {});
  }

  // ---------- 우편번호 5칸 ----------
  var postal = $("postal");
  var boxes = Array.prototype.slice.call(document.querySelectorAll("#step-form .pbox"));

  function renderPostal(pop) {
    var v = postal.value.replace(/\D/g, "").slice(0, 5);
    if (postal.value !== v) postal.value = v;
    boxes.forEach(function (b, i) {
      var ch = v.charAt(i);
      var changed = b.textContent !== ch;
      b.textContent = ch;
      b.classList.toggle("is-current", i === Math.min(v.length, 4));
      if (pop && ch && changed && !reduceMotion) {
        b.classList.remove("pop");
        setTimeout(function () { void b.offsetWidth; b.classList.add("pop"); }, i * 60);
      }
    });
  }
  postal.addEventListener("input", function () { renderPostal(true); clearEmpty(postal.parentNode); });
  postal.addEventListener("focus", function () { renderPostal(false); });
  renderPostal(false);

  // 카카오(다음) 우편번호 서비스
  $("find-address").addEventListener("click", function () {
    if (!window.daum || !window.daum.Postcode) {
      showError("주소 찾기를 불러오지 못했어요. 우편번호와 주소를 직접 써 주세요.");
      return;
    }
    new window.daum.Postcode({
      oncomplete: function (d) {
        var addr = d.roadAddress || d.jibunAddress || d.address;
        var extra = [];
        if (d.bname && /[동로가]$/.test(d.bname)) extra.push(d.bname);
        if (d.buildingName && d.apartment === "Y") extra.push(d.buildingName);
        if (d.roadAddress && extra.length) addr += " (" + extra.join(", ") + ")";
        postal.value = "";
        renderPostal(false);
        postal.value = d.zonecode;
        renderPostal(true);
        $("address").value = addr;
        clearEmpty($("address"));
        clearEmpty(postal.parentNode);
        $("detail").focus();
      },
    }).open();
  });

  // ---------- 빈칸 표시 ----------
  function markEmpty(el) {
    el.classList.remove("is-empty");
    void el.offsetWidth;
    el.classList.add("is-empty");
  }
  function clearEmpty(el) { el.classList.remove("is-empty"); }
  ["name", "address", "detail", "note"].forEach(function (id) {
    $(id).addEventListener("input", function () { clearEmpty($(id)); });
  });
  $("consent").addEventListener("change", function () { clearEmpty($("consent").parentNode); });

  // ---------- 제출 ----------
  function stampAndFinish(payload) {
    var mark = document.querySelector("#envelope .postmark");
    var done = function () {
      $("done-name").textContent = payload.name.trim() + " 님";
      var digits = payload.postal_code.split("");
      document.querySelectorAll("#done-postal .pbox").forEach(function (b, i) { b.textContent = digits[i] || ""; });
      history.replaceState({ step: "done" }, "");
      go("done", "enter-fade", "done-title");
    };
    if (reduceMotion) { done(); return; }
    mark.classList.add("stamping");
    $("envelope").classList.add("bump");
    setTimeout(done, 1100);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    showError("");

    var payload = {
      name: $("name").value,
      postal_code: postal.value.replace(/\s/g, ""),
      address: $("address").value,
      address_detail: $("detail").value,
      phone: $("phone").value,
      note: $("note").value,
      consent: $("consent").checked,
      website: $("website").value,
      elapsed_ms: Date.now() - loadedAt,
    };

    var empty = [];
    if (!payload.name.trim()) empty.push($("name"));
    if (!payload.address.trim()) empty.push($("address"));
    if (!payload.address_detail.trim()) empty.push($("detail"));
    if (!payload.postal_code) empty.push(postal);
    if (!payload.note.trim()) empty.push($("note"));
    if (empty.length) {
      empty.forEach(function (el) { markEmpty(el === postal ? postal.parentNode : el); });
      showError(MESSAGES.required);
      empty[0].focus();
      return;
    }
    if (!/^\d{5}$/.test(payload.postal_code)) {
      markEmpty(postal.parentNode);
      showError("우편번호는 숫자 5자리예요. 주소 찾기로 넣어 주세요.");
      postal.focus();
      return;
    }
    if (!payload.consent) {
      markEmpty($("consent").parentNode);
      showError("동의 칸에 체크해야 편지를 보낼 수 있어요.");
      return;
    }
    if (!ENDPOINT) {
      showError("아직 신청을 받을 준비가 안 됐어요. 조금 뒤에 다시 와 주세요.");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "보내는 중…";

    // Content-Type을 지정하지 않아 text/plain으로 보낸다(CORS 사전 요청 회피).
    fetch(ENDPOINT, { method: "POST", body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok) { stampAndFinish(payload); return; }
        if (res && res.code === "closed") { showClosed(); return; }
        showError((res && (MESSAGES[res.code] || res.error)) || "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
      })
      .catch(function () {
        showError("연결이 끊겼어요. 잠시 뒤 다시 시도해 주세요.");
      })
      .then(function () {
        submitBtn.disabled = false;
        submitBtn.textContent = SUBMIT_LABEL;
      });
  });
})();
