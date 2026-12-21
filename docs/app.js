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

  // ---------- 10. 모바일 하단 고정 바 ----------
  // 좁은 화면(720px 미만)에서만 바가 화면 아래에 붙는다(style.css와 같은 기준).
  var barMq = window.matchMedia("(max-width: 719.98px)");
  var inBar = function () { return barMq.matches; };

  // 본문 아래 여백과 첫 화면 봉투 위치가 바의 실제 높이(오류 문구·홈 바 포함)를 따르게 한다.
  function syncBarHeight() {
    var bar = document.querySelector(".step:not([hidden]) .cta-bar");
    if (!bar || !inBar() || !bar.offsetHeight) return;
    document.documentElement.style.setProperty("--bar-h", bar.offsetHeight + "px");
  }
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(syncBarHeight);
    document.querySelectorAll(".cta-bar").forEach(function (b) { ro.observe(b); });
  }

  // 키보드: 글 쓰는 칸에 커서가 있는 동안 바를 숨기고, 빠지면 다시 보인다.
  function isTextField(el) {
    return !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|hidden)$/.test(el.type)));
  }
  document.addEventListener("focusin", function (e) {
    if (isTextField(e.target)) document.body.classList.add("kb-open");
  });
  document.addEventListener("focusout", function () {
    setTimeout(function () {
      if (!isTextField(document.activeElement)) document.body.classList.remove("kb-open");
    }, 0);
  });

  // 문제 칸 보여 주기: 바가 있으면 키보드를 띄우지 않고 그 칸으로 스크롤만(오류 문구가 바 안에 보이도록),
  // 넓은 화면은 지금처럼 그 칸에 커서를 둔다.
  function revealProblem(input, box) {
    if (inBar()) (box || input).scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    else input.focus();
  }

  // ---------- 단계 전환 ----------
  var steps = { intro: $("step-intro"), form: $("step-form"), done: $("done") };

  function go(name, anim, focusId) {
    Object.keys(steps).forEach(function (k) { steps[k].hidden = k !== name; });
    document.body.setAttribute("data-step", name);
    var el = steps[name];
    el.classList.remove("enter-up", "enter-down", "enter-fade");
    if (anim && !reduceMotion) { void el.offsetWidth; el.classList.add(anim); }
    window.scrollTo(0, 0);
    if (focusId) $(focusId).focus({ preventScroll: true });
    syncBarHeight();
  }

  $("start").addEventListener("click", function () {
    history.pushState({ step: "form" }, "");
    go("form", "enter-up", "form-title");
  });
  $("back").addEventListener("click", function () { history.back(); });
  window.addEventListener("popstate", function () {
    if (sealing || !steps.done.hidden) return;   // 봉투에 담는 중·완료 뒤에는 그대로 둔다
    go("intro", "enter-down", "start");
  });

  function showClosed() {
    go("intro");
    $("start").hidden = true;
    $("deadline").hidden = true;
    $("closed").hidden = false;
    document.body.classList.add("is-closed");
    $("start").closest(".cta-bar").hidden = true;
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

  // ---------- 완료 ----------
  // animate=false(동작 줄이기)면 소인이 찍힌 완료 화면으로 바로 간다.
  function finish(payload, animate) {
    $("done-name").textContent = payload.name.trim() + " 님";
    var digits = payload.postal_code.split("");
    document.querySelectorAll("#done-postal .pbox").forEach(function (b, i) { b.textContent = digits[i] || ""; });
    history.replaceState({ step: "done" }, "");
    var env = document.querySelector("#done .envelope-sent");
    var mark = env.querySelector(".postmark");
    var copy = document.querySelector("#done .done-copy");
    if (!animate) {
      mark.classList.add("is-on");
      go("done", null, "done-title");
      return;
    }
    copy.classList.add("is-waiting");
    go("done", null, "done-title");
    env.classList.add("flip-in");                       // 봉투가 앞면으로 돌아옴
    setTimeout(function () {                            // 6. 소인 쾅
      env.classList.remove("flip-in");
      mark.classList.add("stamping");
      env.classList.add("bump");
    }, 420);
    setTimeout(function () {                            // 「고마워요.」 문구
      copy.classList.remove("is-waiting");
      copy.classList.add("fade-in");
    }, 800);
  }

  // ---------- 6. 마무리: 봉투에 담기 · 접어 넣기 (Figma 22:125) ----------
  // 저장에 성공한 뒤에만 쓴다. 편지지 글은 textContent로만 넣는다.
  var fx = $("fx");
  var sealing = false;
  var SCENES = [
    [0, "s1"],      // ① 편지지로 모임
    [1200, "s2"],   // ② 세 번 접힘 · 봉투 올라옴
    [1650, "s2b"],
    [2200, "s3"],   // ③ 봉투에 쏙
    [2950, "s4"],   // ④ 덮개 닫힘 · 실링
    [3550, "s4b"],  //    뒤집히며 위로
  ];
  var FRONT_AT = 4000;  // ⑤ 앞면 · 소인(완료 화면에서 이어짐, 문구까지 약 5.3초)

  function sealAndFinish(payload) {
    if (reduceMotion) { finish(payload, false); return; }
    sealing = true;
    var line = function (k, text) { fx.querySelector('[data-line="' + k + '"]').textContent = text; };
    line("name", payload.name.trim() + " 님");
    line("address", payload.address.trim());
    line("detail", payload.address_detail.trim());
    line("postal", "우편번호 " + payload.postal_code);
    line("note", payload.note.trim());
    var scale = Math.min(1, window.innerWidth / 390, (window.innerHeight - 32) / 420);
    fx.style.setProperty("--fx-scale", scale.toFixed(3));
    fx.className = "fx";
    fx.hidden = false;
    document.body.classList.add("is-sealing");
    void fx.offsetWidth;
    SCENES.forEach(function (sc) { setTimeout(function () { fx.classList.add(sc[1]); }, sc[0]); });
    setTimeout(function () {
      finish(payload, true);
      fx.classList.add("is-out");
      setTimeout(function () {
        fx.hidden = true;
        fx.className = "fx";
        document.body.classList.remove("is-sealing");
        sealing = false;
      }, 350);
    }, FRONT_AT);
  }

  // ---------- 제출 ----------
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (sealing) return;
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
      revealProblem(empty[0], empty[0] === postal ? postal.closest(".field") : null);
      return;
    }
    if (!/^\d{5}$/.test(payload.postal_code)) {
      markEmpty(postal.parentNode);
      showError("우편번호는 숫자 5자리예요. 주소 찾기로 넣어 주세요.");
      revealProblem(postal, postal.closest(".field"));
      return;
    }
    if (!payload.consent) {
      markEmpty($("consent").parentNode);
      showError("동의 칸에 체크해야 편지를 보낼 수 있어요.");
      revealProblem($("consent"), $("consent").parentNode);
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
        if (res && res.ok) { sealAndFinish(payload); return; }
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
