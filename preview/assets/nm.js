/* Mapo Newmad preview — shared formatting helpers (after data.js). */
(function () {
  var N = window.NM;
  if (!N) return;

  /* 171,133,350,000 -> "1,711.3억" */
  N.eok = function (v, digits) {
    var e = v / 1e8;
    return e.toLocaleString("ko-KR", {
      minimumFractionDigits: digits == null ? 1 : digits,
      maximumFractionDigits: digits == null ? 1 : digits
    });
  };

  /* unit price -> "12억 8,874만" */
  N.won = function (v) {
    var eok = Math.floor(v / 1e8);
    var man = Math.round((v - eok * 1e8) / 1e4);
    if (!eok) return man.toLocaleString("ko-KR") + "만";
    return eok.toLocaleString("ko-KR") + "억 " + (man ? man.toLocaleString("ko-KR") + "만" : "");
  };

  /* unit price -> "12.9억" */
  N.wonShort = function (v) {
    return (v / 1e8).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "억";
  };

  N.man = function (v) { return Math.round(v / 1e4).toLocaleString("ko-KR"); };

  N.pyeong = function (m) { return (m / 3.305785).toFixed(1); };

  N.floor = function (f) { return f + "F"; };

  N.segKo = function (s) {
    return { Residential: "주거", "Co-living": "코리빙", Retail: "상가", Office: "업무" }[s] || s;
  };

  N.segEn = function (s) {
    return { Residential: "RESIDENCE", "Co-living": "CO-LIVING", Retail: "RETAIL", Office: "OFFICE" }[s] || s;
  };

  N.themeKo = function (t) {
    return { Yacht: "요트 · 강변 조망형", Tepee: "티피 · 마스터 스위트형", Caravan: "캐러밴 · 스튜디오형" }[t] || t;
  };

  N.themeEn = function (t) { return (t || "").toUpperCase(); };

  N.typeArea = function (ty) {
    var t = N.types[ty];
    if (!t) return "";
    var a = t.exMin === t.exMax ? t.exMin.toFixed(2) : t.exMin.toFixed(2) + " – " + t.exMax.toFixed(2);
    return a + "㎡";
  };

  N.typeFloors = function (ty) {
    var t = N.types[ty];
    if (!t) return "";
    var fl = t.floors;
    function num(f) { return parseInt(f.replace(/\D/g, ""), 10); }
    if (fl.length === 1) return N.floor(fl[0]);
    return N.floor(fl[0]) + " – " + N.floor(fl[fl.length - 1]);
  };

  N.plan = function (u) { return u.plan && N.plans[u.plan] ? N.plans[u.plan] : ""; };

  N.floorsOf = function (seg) {
    var out = [];
    N.units.forEach(function (u) {
      if (seg && u.seg !== seg) return;
      if (out.indexOf(u.f) === -1) out.push(u.f);
    });
    out.sort(function (a, b) {
      function k(f) { return /^B/.test(f) ? -parseInt(f.slice(1), 10) : parseInt(f, 10); }
      return k(b) - k(a);
    });
    return out;
  };

  N.mailto = function (u) {
    var subject = "[마포 뉴매드] " + u.u + "호 분양 문의";
    var body = "마포 뉴매드 " + u.u + "호 (" + N.floor(u.f) + " · " + u.seg + " · 타입 " + u.ty + ") 문의드립니다.\n\n"
      + "- 전용면적: " + u.ex.toFixed(2) + "㎡\n"
      + "- 계약면적: " + u.ct.toFixed(2) + "㎡\n"
      + "- 분양가: " + N.won(u.p) + "원\n\n"
      + "연락처:\n방문/화상 상담 희망 일정:\n\n"
      + "감사합니다.";
    return "mailto:" + N.facts.mail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  };

  N.mailtoGeneral = function (note) {
    var subject = "[마포 뉴매드] 분양 문의";
    var body = (note || "마포 뉴매드 분양 자료를 요청드립니다.") + "\n\n"
      + "관심 구역(주거/코리빙/상가/업무):\n"
      + "희망 면적·층:\n연락처:\n\n감사합니다.";
    return "mailto:" + N.facts.mail + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  };

  /* 한 개 동, 22개 층 — B2, B1, 1F, 3F…20F */
  N.levels = (function () {
    var lv = ["B2", "B1", "1"];
    for (var i = 3; i <= 20; i++) lv.push(String(i));
    return lv;
  })();
})();
