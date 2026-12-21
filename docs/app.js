(function () {
  "use strict";

  var ENDPOINT = (window.NYL_CONFIG && window.NYL_CONFIG.APPS_SCRIPT_URL) || "";
  var loadedAt = Date.now();
  var $ = function (id) { return document.getElementById(id); };

  var form = $("form");
  var errorBox = $("error");
  var submitBtn = $("submit");

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = !msg;
  }

  function showPanel(id) {
    form.hidden = true;
    $(id).hidden = false;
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
        if (s && s.open === false) { showPanel("closed"); return; }
        if (s && s.closeAt) {
          var text = formatDeadline(s.closeAt);
          if (text) { $("deadline").textContent = "신청은 " + text + "까지 받아요."; $("deadline").hidden = false; }
        }
      })
      .catch(function () {});
  }

  // 카카오(다음) 우편번호 서비스
  $("find-address").addEventListener("click", function () {
    if (!window.daum || !window.daum.Postcode) {
      showError("주소 찾기를 불러오지 못했어요. 우편번호와 주소를 직접 입력해 주세요.");
      return;
    }
    new window.daum.Postcode({
      oncomplete: function (d) {
        var addr = d.roadAddress || d.jibunAddress || d.address;
        var extra = [];
        if (d.bname && /[동로가]$/.test(d.bname)) extra.push(d.bname);
        if (d.buildingName && d.apartment === "Y") extra.push(d.buildingName);
        if (d.roadAddress && extra.length) addr += " (" + extra.join(", ") + ")";
        $("postal").value = d.zonecode;
        $("address").value = addr;
        $("detail").focus();
      },
    }).open();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    showError("");

    var payload = {
      name: $("name").value,
      postal_code: $("postal").value.replace(/\s/g, ""),
      address: $("address").value,
      address_detail: $("detail").value,
      phone: $("phone").value,
      note: $("note").value,
      consent: $("consent").checked,
      website: $("website").value,
      elapsed_ms: Date.now() - loadedAt,
    };

    if (!payload.name.trim() || !payload.postal_code || !payload.address.trim() || !payload.address_detail.trim()) {
      showError("이름, 우편번호, 주소, 상세 주소를 모두 채워 주세요.");
      return;
    }
    if (!/^\d{5}$/.test(payload.postal_code)) {
      showError("우편번호는 숫자 5자리예요. 주소 찾기로 넣어 주세요.");
      return;
    }
    if (!payload.consent) {
      showError("개인정보 수집에 동의해야 신청할 수 있어요.");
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
        if (res && res.ok) { showPanel("done"); return; }
        if (res && res.code === "closed") { showPanel("closed"); return; }
        showError((res && res.error) || "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
      })
      .catch(function () {
        showError("연결이 끊겼어요. 잠시 뒤 다시 시도해 주세요.");
      })
      .then(function () {
        submitBtn.disabled = false;
        submitBtn.textContent = "신청하기 ↗";
      });
  });
})();
