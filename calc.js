/*!
 * calc.js — 로또체크메이트(LottoCheckMate) 순수 계산 로직
 * · 외부 라이브러리 0 · 네트워크 요청 0 · 모든 계산은 브라우저 안에서만 수행됩니다.
 * · 브라우저에서는 window.LottoCalc, 테스트에서는 CommonJS module.exports 로도 쓸 수 있습니다.
 *
 * 포함 기능
 *   1) calcTax(amount)        — 로또 당첨금 세금 계산 (200만 원 이하 비과세 / 3억 이하 22% / 3억 초과 33%)
 *   2) getRank(pick, draw)    — 6개 번호와 회차 당첨번호 대조 (1~5등 / 낙첨, 보너스 처리)
 *   3) analyzeSaju(input)     — 12간지 띠 · 60갑자 · 사주 기둥 · 오행 분포 (100% 로컬 계산)
 *   4) generateSajuGames(inp) — 이름+생년월일+시진+회차 결정론적 시드로 A~E 5게임 생성
 *   5) generateSlotGames(o)   — 슬롯 5게임 (고정수/제외수/겹치지 않는 분산 모드)
 *   6) numberStats(nums)      — 홀짝·총합·번호대 통계
 *   7) calcDeadline(drawDate, today) — 지급기한 1년 D-Day 계산
 *   8) DREAM_KEYWORDS · searchDreams · generateDreamNumbers — 꿈해몽 키워드 44종 → 회차별 결정론적 6번호
 *   9) analyzeDrawStats(draws, limit) — 최근 10회 실측 출현 통계 (최다 TOP5·미출현·홀짝·번호대)
 *  10) calcAvgYears(weeklySpend) — 1등까지 평균 몇 년 / 총 기대 소요비 (수학적 기대값)
 *  11) computeNextDraw(nowMs, base) — 다음 추첨 KST 카운트다운 (추첨 후 자동 다음 주 회차)
 *  12) calcDreamLife(netAmount, opts) — 세후 실수령액 인생 환산 (연봉·생활비·국밥·예금 이자)
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LottoCalc = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ============================================================
   * 상수
   * ============================================================ */
  var LOTTO_SIZE = 6;
  var MIN_NUM = 1;
  var MAX_NUM = 45;
  var TOTAL_COMBINATIONS = 8145060; // C(45, 6)

  var FREE_LIMIT = 2000000;        // 200만 원 이하 비과세
  var TOP_BRACKET_BASE = 300000000; // 과세표준 3억 원 초과 구간
  var TICKET_COST = 1000;           // 복권 구입비 공제
  var BRACKET1_RATE = 0.2;          // 3억 이하 소득세 20%
  var BRACKET2_BASE_TAX = 60000000; // 3억 초과 누진공제 반영 기본세액
  var BRACKET2_RATE = 0.3;          // 3억 초과 한계세율 30%
  var LOCAL_RATE = 0.1;             // 지방소득세 = 소득세 × 10%

  var STEMS = ["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"];
  var STEM_ELEM = ["목", "목", "화", "화", "토", "토", "금", "금", "수", "수"];
  var BRANCHES = ["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"];
  var BRANCH_ELEM = ["수", "토", "목", "목", "토", "화", "화", "토", "금", "금", "토", "수"];
  var ANIMALS = ["쥐", "소", "호랑이", "토끼", "용", "뱀", "말", "양", "원숭이", "닭", "개", "돼지"];
  var ELEMENT_ORDER = ["목", "화", "토", "금", "수"];

  var ELEMENT_INFO = {
    목: {
      label: "목(木)",
      keyword: "성장·시작·도전",
      digits: "끝자리 1·2",
      advice: "새로운 시작과 뻗어 나가는 성장의 기운입니다. 계획을 세우고 첫걸음을 떼는 흐름을 상징해요."
    },
    화: {
      label: "화(火)",
      keyword: "열정·표현·확산",
      digits: "끝자리 3·4",
      advice: "열정과 표현, 밖으로 뻗어 나가는 확산의 기운입니다. 적극적으로 드러내고 나누는 흐름을 상징해요."
    },
    토: {
      label: "토(土)",
      keyword: "안정·중재·신뢰",
      digits: "끝자리 5·6",
      advice: "중심을 잡아 주는 안정과 신뢰, 중재의 기운입니다. 흔들림 없이 기반을 다지는 흐름을 상징해요."
    },
    금: {
      label: "금(金)",
      keyword: "결단·정리·원칙",
      digits: "끝자리 7·8",
      advice: "맺고 끊는 결단과 정리, 원칙의 기운입니다. 불필요한 것을 덜어내고 마무리하는 흐름을 상징해요."
    },
    수: {
      label: "수(水)",
      keyword: "지혜·유연·흐름",
      digits: "끝자리 9·0",
      advice: "상황을 읽는 지혜와 유연함, 흐르는 물의 기운입니다. 막힌 곳을 돌아가는 흐름을 상징해요."
    }
  };

  /* ============================================================
   * 공통 유틸
   * ============================================================ */
  function floor10(n) {
    return Math.floor(n / 10) * 10;
  }

  function isInt(n) {
    return typeof n === "number" && isFinite(n) && Math.floor(n) === n;
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function sortAsc(arr) {
    return arr.slice().sort(function (a, b) { return a - b; });
  }

  function sameNumbers(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  /* 번호대(공식 로또 볼 색상 구간): 1~10 / 11~20 / 21~30 / 31~40 / 41~45 */
  function bandIndex(n) {
    if (n <= 10) return 0;
    if (n <= 20) return 1;
    if (n <= 30) return 2;
    if (n <= 40) return 3;
    return 4;
  }

  /* 수리 오행(한국 전통 끝자리 배속): 1·2 목 / 3·4 화 / 5·6 토 / 7·8 금 / 9·0 수 */
  function elemOfNumber(n) {
    var d = ((n % 10) + 10) % 10;
    if (d === 1 || d === 2) return "목";
    if (d === 3 || d === 4) return "화";
    if (d === 5 || d === 6) return "토";
    if (d === 7 || d === 8) return "금";
    return "수";
  }

  function numbersOfElement(el) {
    var out = [];
    for (var n = MIN_NUM; n <= MAX_NUM; n++) if (elemOfNumber(n) === el) out.push(n);
    return out;
  }

  /* ============================================================
   * 1) 세금 계산
   *    - 200만 원 이하: 비과세 (세금 0원)
   *    - 200만 원 초과:
   *        과세표준 = 당첨금 - 1,000 (복권 구입비 공제)
   *        3억 원 이하: 소득세 = floor10(과세표준 × 20%)
   *        3억 원 초과: 소득세 = floor10(60,000,000 + (과세표준 - 300,000,000) × 30%)
   *        지방소득세 = floor10(소득세 × 10%)
   *      (각 단계 10원 미만 절사)
   * ============================================================ */
  function calcTax(rawAmount) {
    var amount = Number(rawAmount);
    if (!isFinite(amount) || amount <= 0) amount = 0;
    amount = Math.floor(amount);

    if (amount <= FREE_LIMIT) {
      return {
        amount: amount,
        isTaxFree: true,
        bracket: "taxfree",
        bracketLabel: "비과세 (200만 원 이하)",
        ticketDeduction: 0,
        taxableBase: 0,
        incomeTaxRate: 0,
        incomeTax: 0,
        localTax: 0,
        totalTax: 0,
        net: amount,
        netRate: amount > 0 ? 100 : 0
      };
    }

    var taxableBase = amount - TICKET_COST;
    var incomeTax;
    var bracket;
    var bracketLabel;
    var incomeTaxRate;

    if (taxableBase <= TOP_BRACKET_BASE) {
      incomeTax = Math.floor(taxableBase * 2 / 100) * 10; // floor10(taxableBase × 20%)
      bracket = "22";
      bracketLabel = "3억 원 이하 구간 · 소득세 20%";
      incomeTaxRate = 0.2;
    } else {
      var over = taxableBase - TOP_BRACKET_BASE;
      incomeTax = BRACKET2_BASE_TAX + Math.floor(over * 3 / 100) * 10; // floor10(60,000,000 + (과세표준-3억) × 30%)
      bracket = "33";
      bracketLabel = "3억 원 초과 구간 · 소득세 30% (누진)";
      incomeTaxRate = 0.3;
    }

    var localTax = Math.floor(incomeTax / 100) * 10; // floor10(소득세 × 10%)
    var totalTax = incomeTax + localTax;
    var net = amount - totalTax;
    var netRate = amount > 0 ? Math.round(net / amount * 1000) / 10 : 0;

    return {
      amount: amount,
      isTaxFree: false,
      bracket: bracket,
      bracketLabel: bracketLabel,
      ticketDeduction: TICKET_COST,
      taxableBase: taxableBase,
      incomeTaxRate: incomeTaxRate,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: totalTax,
      net: net,
      netRate: netRate
    };
  }

  /* ============================================================
   * 2) 당첨 등수 대조
   * ============================================================ */
  function getRank(pick, draw) {
    var nums = draw && draw.numbers ? draw.numbers : [];
    var bonus = draw ? draw.bonus : null;
    var p = Array.isArray(pick) ? pick : [];
    var set = {};
    var i;
    for (i = 0; i < nums.length; i++) set[nums[i]] = true;

    var matches = 0;
    var bonusMatch = false;
    var seen = {};
    for (i = 0; i < p.length; i++) {
      var n = Number(p[i]);
      if (seen[n]) continue;
      seen[n] = true;
      if (set[n]) matches++;
      if (bonus !== null && n === bonus) bonusMatch = true;
    }

    var rank = 0;
    var label = "낙첨";
    if (matches === 6) { rank = 1; label = "1등"; }
    else if (matches === 5 && bonusMatch) { rank = 2; label = "2등"; }
    else if (matches === 5) { rank = 3; label = "3등"; }
    else if (matches === 4) { rank = 4; label = "4등"; }
    else if (matches === 3) { rank = 5; label = "5등"; }

    return {
      rank: rank,
      label: label,
      matches: matches,
      bonusMatch: bonusMatch,
      matchedBonusOnly: rank === 0 && bonusMatch
    };
  }

  /* ============================================================
   * 3) 사주 · 오행 분석 (로컬 전용)
   * ============================================================ */
  function julianDayNumber(y, m, d) {
    var a = Math.floor((14 - m) / 12);
    var yy = y + 4800 - a;
    var mm = m + 12 * a - 3;
    return d + Math.floor((153 * mm + 2) / 5) + 365 * yy +
      Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
  }

  function normalizeSajuInput(o) {
    o = o && typeof o === "object" ? o : {};
    var name = String(o.name == null ? "" : o.name).trim().slice(0, 20);
    var birthDate = String(o.birthDate == null ? "" : o.birthDate).trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
    if (!m) throw new Error("생년월일을 YYYY-MM-DD 형식으로 입력해 주세요.");
    var year = parseInt(m[1], 10);
    var month = parseInt(m[2], 10);
    var day = parseInt(m[3], 10);
    var chk = new Date(Date.UTC(year, month - 1, day));
    if (chk.getUTCFullYear() !== year || chk.getUTCMonth() !== month - 1 || chk.getUTCDate() !== day) {
      throw new Error("존재하지 않는 날짜입니다.");
    }
    if (year < 1900 || year > 2100) throw new Error("1900년~2100년 사이 생년월일을 입력해 주세요.");

    var hourBranch = -1;
    if (o.hourBranch !== undefined && o.hourBranch !== null && o.hourBranch !== "" && Number(o.hourBranch) !== -1) {
      hourBranch = Number(o.hourBranch);
      if (!isInt(hourBranch) || hourBranch < 0 || hourBranch > 11) {
        throw new Error("태어난 시간(시진) 값이 올바르지 않습니다.");
      }
    }

    var round = (o.round === undefined || o.round === null || o.round === "") ? 1257 : Number(o.round);
    if (!isInt(round) || round < 1 || round > 9999) throw new Error("회차 값이 올바르지 않습니다.");

    return {
      name: name,
      birthDate: birthDate,
      year: year,
      month: month,
      day: day,
      hourBranch: hourBranch,
      round: round
    };
  }

  function makePillar(stemIndex, branchIndex) {
    return {
      stemIndex: stemIndex,
      branchIndex: branchIndex,
      stem: STEMS[stemIndex],
      branch: BRANCHES[branchIndex],
      stemElement: STEM_ELEM[stemIndex],
      branchElement: BRANCH_ELEM[branchIndex],
      text: STEMS[stemIndex] + BRANCHES[branchIndex]
    };
  }

  function analyzeSaju(rawInput) {
    var inp = normalizeSajuInput(rawInput);
    var y = inp.year, m = inp.month, d = inp.day;

    /* 입춘(2월 4일 경) 이전 출생은 전년도 간지로 근사 */
    var beforeIpchun = (m < 2) || (m === 2 && d < 4);
    var pillarYear = beforeIpchun ? y - 1 : y;

    var idx60 = (((pillarYear - 4) % 60) + 60) % 60;
    var yStem = idx60 % 10;
    var yBranch = idx60 % 12;
    var yearPillar = makePillar(yStem, yBranch);

    /* 월주(절기 근사): 2월=인월 ... 12월=자월, 1월=축월 */
    var mBranch = (m + 12) % 12;
    var mBase = [2, 4, 6, 8, 0][yStem % 5]; // 갑·기년 병인월, 을·경년 무인월, 병·신년 경인월, 정·임년 임인월, 무·계년 갑인월
    var mStem = (mBase + ((mBranch - 2 + 12) % 12)) % 10;
    var monthPillar = makePillar(mStem, mBranch);

    /* 일주: 율리우스일(JDN) 기반 60갑자 (2000-01-01 = 무오일 기준 검산) */
    var jdn = julianDayNumber(y, m, d);
    var dStem = (((jdn + 9) % 10) + 10) % 10;
    var dBranch = (((jdn + 1) % 12) + 12) % 12;
    var dayPillar = makePillar(dStem, dBranch);

    /* 시주: 오서법(일간 기준) — 시간 모름이면 제외 */
    var hourPillar = null;
    if (inp.hourBranch >= 0) {
      var hStem = ((dStem % 5) * 2 + inp.hourBranch) % 10;
      hourPillar = makePillar(hStem, inp.hourBranch);
    }

    var pillars = {
      year: yearPillar,
      month: monthPillar,
      day: dayPillar,
      hour: hourPillar
    };

    /* 오행 분포: 천간 + 지지 글자 수를 셈 (연·월·일 = 6글자, 시간 포함 = 8글자) */
    var counts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
    var list = [yearPillar, monthPillar, dayPillar];
    if (hourPillar) list.push(hourPillar);
    list.forEach(function (p) {
      counts[p.stemElement]++;
      counts[p.branchElement]++;
    });
    var total = (hourPillar ? 8 : 6);
    var pct = {};
    ELEMENT_ORDER.forEach(function (el) {
      pct[el] = Math.round(counts[el] / total * 1000) / 10;
    });

    var deficient = ELEMENT_ORDER[0];
    var minCount = counts[deficient];
    ELEMENT_ORDER.forEach(function (el) {
      if (counts[el] < minCount) { minCount = counts[el]; deficient = el; }
    });

    var info = ELEMENT_INFO[deficient];
    var deficiencyAdvice =
      "가장 부족한 오행은 " + info.label + "(" + pct[deficient].toFixed(1) + "%)입니다. " +
      info.label + "은 " + info.keyword + "의 기운이며, 번호 " + info.digits + "이 " + deficient + "(으)로 배속됩니다. " +
      "B 게임은 " + info.label + " 번호를 2개 이상 담아 오행 균형을 맞춘 재미용 조합입니다. " +
      "사주 오행 해석과 번호 조합은 참고·재미용이며 당첨이나 확률을 보장하지 않습니다.";

    var seedStr = [inp.name || "-", inp.birthDate, inp.hourBranch, inp.round].join("|");
    var hash = cyrb128(seedStr);
    var seedCode = ((hash[0] ^ hash[3]) >>> 0).toString(16).padStart(8, "0");

    return {
      input: inp,
      seedStr: seedStr,
      seedCode: seedCode,
      zodiac: {
        pillarYear: pillarYear,
        beforeIpchun: beforeIpchun,
        index60: idx60,
        stemIndex: yStem,
        branchIndex: yBranch,
        stem: yearPillar.stem,
        branch: yearPillar.branch,
        stemElement: yearPillar.stemElement,
        branchElement: yearPillar.branchElement,
        ganji: yearPillar.text,
        ganjiFull: yearPillar.text + "년",
        animal: ANIMALS[yBranch],
        label: ANIMALS[yBranch] + "띠 · " + yearPillar.text + "년"
      },
      pillars: pillars,
      elements: {
        order: ELEMENT_ORDER.slice(),
        counts: counts,
        pct: pct,
        total: total,
        deficient: deficient,
        deficientInfo: info,
        advice: deficiencyAdvice
      }
    };
  }

  /* ============================================================
   * 결정론적 난수 (cyrb128 + mulberry32)
   * ============================================================ */
  function cyrb128(str) {
    var h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (var i = 0, k; i < str.length; i++) {
      k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    h1 ^= (h2 ^ h3 ^ h4); h2 ^= h1; h3 ^= h1; h4 ^= h1;
    return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeRng(seedStr) {
    var h = cyrb128(String(seedStr));
    var rng = mulberry32((h[0] ^ h[1] ^ h[2] ^ h[3]) >>> 0);
    for (var i = 0; i < 8; i++) rng();
    return rng;
  }

  function shuffleInPlace(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function drawSix(rng) {
    var pool = [];
    for (var n = MIN_NUM; n <= MAX_NUM; n++) pool.push(n);
    shuffleInPlace(pool, rng);
    return sortAsc(pool.slice(0, LOTTO_SIZE));
  }

  /* ============================================================
   * 4) 번호 통계
   * ============================================================ */
  function numberStats(nums) {
    var arr = sortAsc(nums || []);
    var odd = 0, even = 0, sum = 0;
    var bands = [0, 0, 0, 0, 0];
    var consecutive = 0;
    var minGap = 99, maxGap = 0;
    for (var i = 0; i < arr.length; i++) {
      var n = arr[i];
      sum += n;
      if (n % 2 === 1) odd++; else even++;
      bands[bandIndex(n)]++;
      if (i > 0) {
        var g = n - arr[i - 1];
        if (g === 1) consecutive++;
        if (g < minGap) minGap = g;
        if (g > maxGap) maxGap = g;
      }
    }
    return {
      odd: odd,
      even: even,
      sum: sum,
      bands: bands,
      consecutive: consecutive,
      minGap: arr.length > 1 ? minGap : 0,
      maxGap: maxGap
    };
  }

  function countElemIn(nums, el) {
    var c = 0;
    for (var i = 0; i < nums.length; i++) if (elemOfNumber(nums[i]) === el) c++;
    return c;
  }

  /* ============================================================
   * 5) 사주 5게임 (결정론적)
   *    A 균형형 · B 부족오행 보강형 · C 띠 행운배치형 · D 분산형 · E 슬롯 행운형
   * ============================================================ */
  var SAJU_GAME_META = {
    A: { label: "A 균형형", theme: "홀짝 균형과 번호대 고른 분포, 총합 100~170" },
    B: { label: "B 부족오행 보강형", theme: "부족한 오행에 배속된 번호를 2개 이상 포함" },
    C: { label: "C 띠 행운배치형", theme: "띠의 지지 오행 번호 2개 + 천간 오행 번호 포함" },
    D: { label: "D 분산형", theme: "5개 번호대에 고루 분포하고 간격 4 이상" },
    E: { label: "E 슬롯 행운형", theme: "시드 기반 무작위 슬롯형 조합" }
  };

  var SAJU_PREDICATES = {
    A: function (nums, st) {
      var usedBands = st.bands.filter(function (c) { return c > 0; }).length;
      return st.odd >= 2 && st.odd <= 4 && st.sum >= 100 && st.sum <= 170 && usedBands >= 4;
    },
    B: function (nums, st, ctx) {
      return countElemIn(nums, ctx.deficient) >= 2;
    },
    C: function (nums, st, ctx) {
      var b = countElemIn(nums, ctx.branchEl);
      var s = countElemIn(nums, ctx.stemEl);
      if (ctx.branchEl === ctx.stemEl) return b >= 3;
      return b >= 2 && s >= 1;
    },
    D: function (nums, st) {
      return st.bands.every(function (c) { return c >= 1; }) && st.minGap >= 4;
    },
    E: function () { return true; }
  };

  function fallbackNumbers(key, ctx) {
    if (key === "A") return [3, 12, 18, 27, 35, 42];
    if (key === "B") {
      var elNums = numbersOfElement(ctx.deficient);
      var base = [elNums[0], elNums[1]];
      for (var n = 1; n <= 45 && base.length < 6; n++) {
        if (base.indexOf(n) < 0) base.push(n);
      }
      return sortAsc(base.slice(0, 6));
    }
    if (key === "C") {
      var bNums = numbersOfElement(ctx.branchEl);
      var sNums = numbersOfElement(ctx.stemEl);
      var list = [bNums[0], bNums[1], sNums[0]];
      for (var x = 1; x <= 45 && list.length < 6; x++) {
        if (list.indexOf(x) < 0) list.push(x);
      }
      return sortAsc(list.slice(0, 6));
    }
    if (key === "D") return [3, 13, 18, 23, 33, 42];
    return [7, 14, 21, 28, 35, 42];
  }

  function generateSajuGames(rawInput) {
    var profile = analyzeSaju(rawInput);
    var inp = profile.input;
    var ctx = {
      deficient: profile.elements.deficient,
      branchEl: profile.zodiac.branchElement,
      stemEl: profile.zodiac.stemElement
    };
    var baseSeed = profile.seedStr + "|" + inp.round;
    var keys = ["A", "B", "C", "D", "E"];
    var used = {};
    var games = [];

    keys.forEach(function (key) {
      var rng = makeRng(baseSeed + "|game:" + key);
      var picked = null;
      for (var attempt = 0; attempt < 900; attempt++) {
        var cand = drawSix(rng);
        var st = numberStats(cand);
        if (!SAJU_PREDICATES[key](cand, st, ctx)) continue;
        var sig = cand.join(",");
        if (used[sig]) continue;
        picked = cand;
        used[sig] = true;
        break;
      }
      if (!picked) {
        var fb = fallbackNumbers(key, ctx);
        var tries = 0;
        while (used[fb.join(",")] && tries < 80) {
          tries++;
          var shift = tries;
          fb = sortAsc(fb.map(function (v) { return ((v + shift - 1) % 45) + 1; }));
          var dup = false;
          for (var fi = 1; fi < fb.length; fi++) if (fb[fi] === fb[fi - 1]) dup = true;
          if (dup) fb = fallbackNumbers(key, ctx);
        }
        picked = fb;
        used[fb.join(",")] = true;
      }
      games.push({
        key: key,
        label: SAJU_GAME_META[key].label,
        theme: SAJU_GAME_META[key].theme,
        numbers: picked,
        stats: numberStats(picked)
      });
    });

    var out = {};
    for (var k in profile) if (Object.prototype.hasOwnProperty.call(profile, k)) out[k] = profile[k];
    out.games = games;
    return out;
  }

  /* ============================================================
   * 6) 슬롯 5게임
   *    opts: { fixed:[], excluded:[], spread:bool, seed?:string|number }
   * ============================================================ */
  function sanitizeNumberList(list) {
    var out = [];
    var seen = {};
    (list || []).forEach(function (raw) {
      var n = Number(raw);
      if (!isInt(n) || n < MIN_NUM || n > MAX_NUM) return;
      if (seen[n]) return;
      seen[n] = true;
      out.push(n);
    });
    return sortAsc(out);
  }

  function makeSlotLine(index, nums) {
    var letters = "ABCDE";
    return {
      key: letters.charAt(index),
      label: "게임 " + letters.charAt(index),
      numbers: sortAsc(nums),
      stats: numberStats(nums)
    };
  }

  function generateSlotGames(opts) {
    opts = opts && typeof opts === "object" ? opts : {};
    var fixed = sanitizeNumberList(opts.fixed);
    if (fixed.length > 5) throw new Error("고정수는 최대 5개까지 선택할 수 있습니다. (6개면 모든 게임이 같은 번호가 됩니다)");
    var fixedSet = {};
    fixed.forEach(function (n) { fixedSet[n] = true; });

    var excluded = sanitizeNumberList(opts.excluded).filter(function (n) { return !fixedSet[n]; });
    var excludedSet = {};
    excluded.forEach(function (n) { excludedSet[n] = true; });

    var need = LOTTO_SIZE - fixed.length;
    var pool = [];
    for (var n = MIN_NUM; n <= MAX_NUM; n++) {
      if (!fixedSet[n] && !excludedSet[n]) pool.push(n);
    }
    if (pool.length < need) throw new Error("제외수가 너무 많아 게임을 만들 수 없습니다. 제외수를 줄여 주세요.");

    var spread = !!opts.spread;
    var seedStr = (opts.seed === undefined || opts.seed === null)
      ? (String(Date.now()) + "|" + Math.random())
      : String(opts.seed);
    var rng = makeRng("slot|" + (spread ? "spread" : "free") + "|" + seedStr);

    var lines = [];
    if (spread) {
      /* 겹치지 않는 분산 모드: 번호 풀을 섞어 5게임에 순서대로 나눠 담아 게임 간 중복을 최소화 */
      var bag = shuffleInPlace(pool.slice(), rng);
      var bagIdx = 0;
      for (var g = 0; g < 5; g++) {
        var nums = fixed.slice();
        var guard = 0;
        while (nums.length < LOTTO_SIZE && guard < 5000) {
          if (bagIdx >= bag.length) {
            bag = shuffleInPlace(pool.slice(), rng);
            bagIdx = 0;
          }
          var v = bag[bagIdx++];
          if (nums.indexOf(v) < 0) nums.push(v);
          guard++;
        }
        lines.push(makeSlotLine(g, nums));
      }
    } else {
      for (var g2 = 0; g2 < 5; g2++) {
        var shuffled = shuffleInPlace(pool.slice(), rng);
        var nums2 = fixed.concat(shuffled.slice(0, need));
        lines.push(makeSlotLine(g2, nums2));
      }
    }
    return lines;
  }

  /* ============================================================
   * 7) 지급기한 D-Day 계산
   * ============================================================ */
  function parseYmd(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || "").trim());
    if (!m) return null;
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d, ms: dt.getTime() };
  }

  function formatYmd(ms) {
    var dt = new Date(ms);
    var y = dt.getUTCFullYear();
    var m = pad2(dt.getUTCMonth() + 1);
    var d = pad2(dt.getUTCDate());
    return y + "-" + m + "-" + d;
  }

  var DAY_MS = 86400000;

  function addDaysYmd(ymd, days) {
    var p = parseYmd(ymd);
    if (!p) return null;
    return formatYmd(p.ms + days * DAY_MS);
  }

  function addYearsYmd(ymd, years) {
    var p = parseYmd(ymd);
    if (!p) return null;
    var ny = p.y + years;
    var lastDay = new Date(Date.UTC(ny, p.m, 0)).getUTCDate();
    var nd = Math.min(p.d, lastDay);
    return formatYmd(Date.UTC(ny, p.m - 1, nd));
  }

  function weekdayKo(ymd) {
    var p = parseYmd(ymd);
    if (!p) return "";
    return ["일", "월", "화", "수", "목", "금", "토"][new Date(p.ms).getUTCDay()];
  }

  /* 지급기한: 추첨일 익일 지급개시, 추첨일로부터 1년(같은 월·일) 만료 */
  function calcDeadline(drawDateStr, todayDateStr) {
    var draw = parseYmd(drawDateStr);
    if (!draw) throw new Error("추첨일을 YYYY-MM-DD 형식으로 입력해 주세요.");
    var startDate = addDaysYmd(drawDateStr, 1);
    var expireDate = addYearsYmd(drawDateStr, 1);
    var today = todayDateStr ? parseYmd(todayDateStr) : null;
    if (!today) {
      var now = new Date();
      today = parseYmd(now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate()));
    }
    var expire = parseYmd(expireDate);
    var daysLeft = Math.round((expire.ms - today.ms) / DAY_MS);
    var expired = daysLeft < 0;
    var isToday = daysLeft === 0;
    return {
      drawDate: formatYmd(draw.ms),
      drawWeekday: weekdayKo(drawDateStr),
      startDate: startDate,
      startWeekday: weekdayKo(startDate),
      expireDate: expireDate,
      expireWeekday: weekdayKo(expireDate),
      today: formatYmd(today.ms),
      daysLeft: daysLeft,
      expired: expired,
      isToday: isToday,
      label: expired ? "지급기한 지남" : (isToday ? "D-DAY (오늘 마감)" : "D-" + daysLeft)
    };
  }

  /* ============================================================
   * 8) 꿈해몽 키워드 44종 → 회차별 번호 (재미·참고용 · 100% 로컬)
   * ============================================================ */
  var DREAM_KEYWORDS = [
    { id: "pig", keyword: "돼지", popular: true, line: "돼지꿈은 재물과 풍요를 상징하는 대표적인 재미 해몽으로 전해져요." },
    { id: "poop", keyword: "똥/대변", popular: true, line: "똥꿈은 재물이 들어오거나 막혔던 일이 풀린다고 이야기하는 재미있는 꿈이에요." },
    { id: "ancestor", keyword: "조상", popular: false, line: "조상이 꿈에 나오면 가족의 조언이나 뿌리를 돌아보라는 신호로 풀이하기도 해요." },
    { id: "fire", keyword: "불/화재", popular: false, line: "불꿈은 열정과 기운이 오르는 흐름, 화재는 새로운 시작을 뜻한다고 해석해요." },
    { id: "snake", keyword: "뱀", popular: true, line: "뱀꿈은 변화와 재물, 때로는 경계해야 할 관계를 함께 상징한다고 이야기해요." },
    { id: "dragon", keyword: "용", popular: true, line: "용꿈은 큰 기회와 성취를 상징하는 대표적인 꿈으로 전해져요." },
    { id: "water", keyword: "물/바다", popular: true, line: "맑은 물은 재물과 흐름, 바다를 건너는 꿈은 큰 도전을 뜻한다고 풀이해요." },
    { id: "money", keyword: "금/돈", popular: true, line: "돈이나 금을 줍는 꿈은 재물운을 상징하는 고전적인 이야기로 전해져요." },
    { id: "lotto", keyword: "복권", popular: true, line: "복권이 보이는 꿈은 설레는 기대를 담은 상징으로 재미있게 풀이해요." },
    { id: "baby", keyword: "아기/임신", popular: true, line: "아기나 임신은 새로운 시작과 계획이 싹트는 것을 상징한다고 해석해요." },
    { id: "car", keyword: "자동차", popular: false, line: "자동차는 삶의 진행 방향과 속도를 상징하고, 새 차는 새 출발을 뜻해요." },
    { id: "house", keyword: "집/이사", popular: false, line: "집은 안정과 가정을, 이사는 환경의 변화와 새 출발을 상징해요." },
    { id: "exam", keyword: "시험/합격", popular: false, line: "시험은 준비와 도전을, 합격은 노력의 결실을 상징한다고 풀이해요." },
    { id: "tooth", keyword: "치아", popular: false, line: "치아가 빠지는 꿈은 변화를 앞둔 심리나 가족의 안부를 돌아보라는 이야기로 풀이해요." },
    { id: "blood", keyword: "피", popular: false, line: "피는 생명력과 강한 감정, 관계의 변화를 상징한다고 해석해요." },
    { id: "tiger", keyword: "호랑이", popular: true, line: "호랑이꿈은 용기와 힘, 큰 권위를 상징하는 대표적인 꿈이에요." },
    { id: "dog", keyword: "개", popular: false, line: "개는 충직함과 우정, 가까운 사람과의 관계를 상징해요." },
    { id: "cat", keyword: "고양이", popular: false, line: "고양이는 독립심과 섬세한 감각, 때로는 비밀스러운 일을 상징해요." },
    { id: "fish", keyword: "물고기", popular: true, line: "물고기는 재물과 풍요, 노력의 결실을 상징하는 꿈이에요." },
    { id: "turtle", keyword: "거북이", popular: false, line: "거북이는 장수와 꾸준함, 느리지만 확실한 성장을 상징해요." },
    { id: "bird", keyword: "학/새", popular: false, line: "새는 자유와 좋은 소식, 학은 높은 뜻과 출세를 상징한다고 풀이해요." },
    { id: "tree", keyword: "나무", popular: false, line: "나무는 성장과 건강, 가족의 기반을 상징해요." },
    { id: "flower", keyword: "꽃", popular: false, line: "꽃은 기쁨과 아름다움, 새로운 인연이나 감정의 개화를 상징해요." },
    { id: "mountain", keyword: "산", popular: false, line: "산은 목표와 도전, 오르는 꿈은 성취를 향한 여정을 상징해요." },
    { id: "sky", keyword: "하늘/비행", popular: false, line: "하늘을 나는 꿈은 자유와 높은 목표, 시야의 확장을 상징해요." },
    { id: "rain", keyword: "비/눈", popular: false, line: "비는 감정의 정화와 풍요를, 눈은 깨끗한 새 출발을 상징해요." },
    { id: "moon", keyword: "달/해", popular: false, line: "해는 활력과 성공, 달은 감성과 내면의 빛을 상징해요." },
    { id: "star", keyword: "별", popular: false, line: "별은 희망과 소원, 먼 목표를 향한 안내를 상징해요." },
    { id: "marriage", keyword: "결혼", popular: false, line: "결혼은 약속과 변화, 새로운 관계의 시작을 상징해요." },
    { id: "breakup", keyword: "이별", popular: false, line: "이별은 변화와 성장의 전환점, 정리의 시간을 상징해요." },
    { id: "fall", keyword: "추락", popular: false, line: "떨어지는 꿈은 부담이나 불안이 풀리려는 심리를 상징한다고 해석해요." },
    { id: "chase", keyword: "쫓김", popular: false, line: "쫓기는 꿈은 마음속 압박이나 미뤄 둔 일을 돌아보라는 신호로 풀이해요." },
    { id: "shoe", keyword: "신발", popular: false, line: "신발은 길과 발걸음, 새로운 여정이나 기회를 상징해요." },
    { id: "key", keyword: "열쇠", popular: false, line: "열쇠는 해결과 기회, 잠긴 문제를 여는 실마리를 상징해요." },
    { id: "clock", keyword: "시계", popular: false, line: "시계는 시간과 기회, 계획의 흐름을 상징해요." },
    { id: "mirror", keyword: "거울", popular: false, line: "거울은 자기 성찰과 정체성, 솔직한 마음을 비추는 상징이에요." },
    { id: "book", keyword: "책", popular: false, line: "책은 지식과 배움, 새로운 정보나 시험 준비를 상징해요." },
    { id: "travel", keyword: "여행", popular: false, line: "여행은 변화와 탐험, 낯선 경험을 향한 설렘을 상징해요." },
    { id: "food", keyword: "음식/밥", popular: false, line: "음식은 에너지와 풍요, 함께 먹는 꿈은 인연과 나눔을 상징해요." },
    { id: "police", keyword: "경찰", popular: false, line: "경찰은 질서와 보호, 규칙이나 책임을 상징한다고 풀이해요." },
    { id: "treasure", keyword: "보물", popular: false, line: "보물은 숨은 가치와 기회, 뜻밖의 발견을 상징해요." },
    { id: "plane", keyword: "비행기", popular: false, line: "비행기는 먼 곳으로의 도약과 변화, 새로운 목표를 상징해요." },
    { id: "river", keyword: "강", popular: false, line: "강은 흐르는 시간과 재물, 삶의 방향을 상징해요." },
    { id: "door", keyword: "문", popular: false, line: "문은 선택과 기회, 새로운 단계로 들어가는 경계를 상징해요." }
  ];

  function normalizeQuery(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, "");
  }

  function searchDreams(query) {
    var q = normalizeQuery(query);
    if (!q) return DREAM_KEYWORDS.slice();
    return DREAM_KEYWORDS.filter(function (d) {
      return normalizeQuery(d.keyword).indexOf(q) >= 0;
    });
  }

  function findDream(key) {
    var k = String(key == null ? "" : key).trim();
    var i;
    for (i = 0; i < DREAM_KEYWORDS.length; i++) {
      if (DREAM_KEYWORDS[i].id === k || DREAM_KEYWORDS[i].keyword === k) return DREAM_KEYWORDS[i];
    }
    var q = normalizeQuery(k);
    if (q) {
      for (i = 0; i < DREAM_KEYWORDS.length; i++) {
        if (normalizeQuery(DREAM_KEYWORDS[i].keyword).indexOf(q) >= 0) return DREAM_KEYWORDS[i];
      }
    }
    return null;
  }

  function generateDreamNumbers(dreamKey, round) {
    var d = findDream(dreamKey);
    if (!d) throw new Error("꿈 키워드를 찾을 수 없습니다.");
    var r = (round === undefined || round === null || round === "") ? 1257 : Number(round);
    if (!isInt(r) || r < 1 || r > 9999) throw new Error("회차 값이 올바르지 않습니다.");
    var seedStr = "dream|" + d.id + "|" + r;
    var rng = makeRng(seedStr);
    var nums = drawSix(rng);
    var hash = cyrb128(seedStr);
    var seedCode = ((hash[0] ^ hash[3]) >>> 0).toString(16).padStart(8, "0");
    return {
      id: d.id,
      keyword: d.keyword,
      line: d.line,
      round: r,
      numbers: nums,
      stats: numberStats(nums),
      seedCode: seedCode
    };
  }

  /* ============================================================
   * 9) 최근 10회 실측 출현 통계 (본번호만 · 보너스 제외)
   * ============================================================ */
  function round1(x) { return Math.round(x * 10) / 10; }

  function analyzeDrawStats(draws, limit) {
    var list = (draws || []).slice(0, limit || 10);
    var counts = [];
    var n, i;
    for (n = 0; n <= MAX_NUM; n++) counts[n] = 0;
    var total = 0;
    list.forEach(function (d) {
      (d.numbers || []).forEach(function (v) {
        v = Number(v);
        if (isInt(v) && v >= MIN_NUM && v <= MAX_NUM) {
          counts[v]++;
          total++;
        }
      });
    });

    var odd = 0, even = 0;
    var bands = [0, 0, 0, 0, 0];
    var missing = [];
    var ranked = [];
    for (n = MIN_NUM; n <= MAX_NUM; n++) {
      var c = counts[n];
      if (c === 0) missing.push(n);
      else ranked.push({ n: n, count: c });
      if (n % 2 === 1) odd += c; else even += c;
      bands[bandIndex(n)] += c;
    }
    ranked.sort(function (a, b) { return (b.count - a.count) || (a.n - b.n); });

    var bandPcts = bands.map(function (v) { return total > 0 ? round1(v / total * 100) : 0; });
    var rounds = list.map(function (d) { return d.round; }).sort(function (a, b) { return a - b; });

    return {
      rounds: list.length,
      fromRound: rounds.length ? rounds[0] : null,
      toRound: rounds.length ? rounds[rounds.length - 1] : null,
      totalNumbers: total,
      counts: counts,
      top5: ranked.slice(0, 5),
      ranked: ranked,
      missing: missing,
      missingCount: missing.length,
      odd: odd,
      even: even,
      oddPct: total > 0 ? round1(odd / total * 100) : 0,
      evenPct: total > 0 ? round1(even / total * 100) : 0,
      bands: bands,
      bandPcts: bandPcts
    };
  }

  /* ============================================================
   * 10) 1등까지 평균 몇 년? (수학적 기대값)
   *     1게임 1,000원 · 1등 확률 1/8,145,060 · 주당 게임 수 = floor(주당 금액 / 1,000)
   * ============================================================ */
  function calcAvgYears(weeklySpend) {
    var w = Number(weeklySpend);
    if (!isFinite(w) || w < 0) w = 0;
    w = Math.floor(w);
    var gamesPerWeek = Math.floor(w / TICKET_COST);
    var gamesPerYear = gamesPerWeek * 52;
    var years = gamesPerYear > 0 ? TOTAL_COMBINATIONS / gamesPerYear : null;
    var totalCost = TOTAL_COMBINATIONS * TICKET_COST; // 8,145,060,000원 (구매 금액과 무관)
    var totalCostEok = Math.round(totalCost / 100000000 * 100) / 100;
    return {
      weeklySpend: w,
      ticketCost: TICKET_COST,
      gamesPerWeek: gamesPerWeek,
      gamesPerYear: gamesPerYear,
      years: years,
      yearsRounded: years === null ? null : Math.floor(years),
      totalGames: TOTAL_COMBINATIONS,
      totalCost: totalCost,
      totalCostEok: totalCostEok,
      totalCostLabel: "약 " + totalCostEok.toFixed(2) + "억 원"
    };
  }

  /* ============================================================
   * 11) 다음 추첨 KST 카운트다운 (Asia/Seoul = UTC+9 고정)
   *     추첨 시각(20:35 KST)이 지나면 자동으로 다음 주 토요일 회차로 넘어간다.
   * ============================================================ */
  var KST_OFFSET_MS = 9 * 3600000;

  function kstWallToUtcMs(ymd, hh, mm) {
    var p = parseYmd(ymd);
    if (!p) return NaN;
    return Date.UTC(p.y, p.m - 1, p.d, hh || 0, mm || 0, 0, 0) - KST_OFFSET_MS;
  }

  function computeNextDraw(nowMs, base) {
    base = base && typeof base === "object" ? base : {};
    var round = Number(base.round);
    if (!isInt(round) || round < 1) round = 1257;
    var date = String(base.date || "2027-01-02");
    var tm = /^(\d{1,2}):(\d{2})$/.exec(String(base.time || "20:35"));
    var hh = tm ? parseInt(tm[1], 10) : 20;
    var mm = tm ? parseInt(tm[2], 10) : 35;
    var now = Number(nowMs);
    if (!isFinite(now)) now = Date.now();

    var target = kstWallToUtcMs(date, hh, mm);
    if (!isFinite(target)) {
      date = "2027-01-02";
      target = kstWallToUtcMs(date, hh, mm);
    }
    var guard = 0;
    while (target <= now && guard < 10400) {
      round += 1;
      date = addDaysYmd(date, 7);
      target = kstWallToUtcMs(date, hh, mm);
      guard++;
    }
    var diff = Math.max(0, target - now);
    var sec = Math.floor(diff / 1000);
    var days = Math.floor(sec / 86400);
    var hours = Math.floor((sec % 86400) / 3600);
    var minutes = Math.floor((sec % 3600) / 60);
    var seconds = sec % 60;
    return {
      round: round,
      date: date,
      weekday: weekdayKo(date),
      time: pad2(hh) + ":" + pad2(mm),
      tz: "KST",
      targetMs: target,
      diffMs: diff,
      days: days,
      hours: hours,
      minutes: minutes,
      seconds: seconds,
      isDrawDay: days === 0,
      label: "D-" + days + "일 " + pad2(hours) + ":" + pad2(minutes) + ":" + pad2(seconds)
    };
  }

  /* ============================================================
   * 12) 1등 되면 뭐 하지? — 세후 실수령 인생 환산기
   * ============================================================ */
  function calcDreamLife(netAmount, opts) {
    opts = opts && typeof opts === "object" ? opts : {};
    var net = Number(netAmount);
    if (!isFinite(net) || net < 0) net = 0;
    net = Math.floor(net);

    var salary = Number(opts.annualSalary);
    if (!isFinite(salary) || salary <= 0) salary = 50000000;
    var living = Number(opts.monthlyLiving);
    if (!isFinite(living) || living <= 0) living = 5000000;
    var soup = Number(opts.soupPrice);
    if (!isFinite(soup) || soup <= 0) soup = 10000;
    var rate = opts.annualRate === undefined || opts.annualRate === null ? 0.035 : Number(opts.annualRate);
    if (!isFinite(rate) || rate < 0) rate = 0.035;
    var taxRate = opts.interestTaxRate === undefined || opts.interestTaxRate === null ? 0.154 : Number(opts.interestTaxRate);
    if (!isFinite(taxRate) || taxRate < 0) taxRate = 0.154;

    var annualGross = net * rate;
    return {
      net: net,
      annualSalary: salary,
      monthlyLiving: living,
      soupPrice: soup,
      annualRate: rate,
      interestTaxRate: taxRate,
      salaryYears: Math.round(net / salary * 10) / 10,
      livingMonths: Math.floor(net / living),
      livingYears: Math.round(net / (living * 12) * 10) / 10,
      soupBowls: Math.floor(net / soup),
      interest: {
        annualGross: Math.floor(annualGross),
        monthlyGross: Math.floor(annualGross / 12),
        monthlyNet: Math.floor(annualGross * (1 - taxRate) / 12)
      }
    };
  }

  /* ============================================================
   * 공개 API
   * ============================================================ */
  return {
    LOTTO_SIZE: LOTTO_SIZE,
    MIN_NUM: MIN_NUM,
    MAX_NUM: MAX_NUM,
    TOTAL_COMBINATIONS: TOTAL_COMBINATIONS,
    FREE_LIMIT: FREE_LIMIT,
    TOP_BRACKET_BASE: TOP_BRACKET_BASE,
    TICKET_COST: TICKET_COST,
    ELEMENT_ORDER: ELEMENT_ORDER,
    ELEMENT_INFO: ELEMENT_INFO,
    STEMS: STEMS,
    BRANCHES: BRANCHES,
    ANIMALS: ANIMALS,

    calcTax: calcTax,
    getRank: getRank,
    bandIndex: bandIndex,
    elemOfNumber: elemOfNumber,
    numbersOfElement: numbersOfElement,
    numberStats: numberStats,
    analyzeSaju: analyzeSaju,
    generateSajuGames: generateSajuGames,
    generateSlotGames: generateSlotGames,
    calcDeadline: calcDeadline,
    DREAM_KEYWORDS: DREAM_KEYWORDS,
    searchDreams: searchDreams,
    findDream: findDream,
    generateDreamNumbers: generateDreamNumbers,
    analyzeDrawStats: analyzeDrawStats,
    calcAvgYears: calcAvgYears,
    computeNextDraw: computeNextDraw,
    calcDreamLife: calcDreamLife,
    kstWallToUtcMs: kstWallToUtcMs,
    addDaysYmd: addDaysYmd,
    addYearsYmd: addYearsYmd,
    weekdayKo: weekdayKo,
    julianDayNumber: julianDayNumber,
    pad2: pad2,
    cyrb128: cyrb128,
    mulberry32: mulberry32
  };
});
