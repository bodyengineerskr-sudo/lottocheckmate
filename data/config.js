/*!
 * config.js — 로또체크메이트(LottoCheckMate) 공개 런타임 설정 (로컬 전용 · 서버/비밀값 0개)
 * · 브랜드명을 바꾸려면 이 파일의 SITE_NAME · SITE_NAME_EN · SITE_TAGLINE 세 줄만 고치면
 *   index.html · legal.html의 data-site-* 바인딩과 title·og 메타가 한 번에 바뀝니다.
 * · SITE_URL 은 배포(실제 주소 확정) 전까지 빈 문자열로 둡니다.
 *   값을 채우면 app.js가 canonical · og:url 을 자동 반영합니다. (sitemap.xml의 https://bodyengineerskr-sudo.github.io/lottocheckmate 도 함께 치환)
 * · 추천 GitHub 저장소 slug: lottocheckmate (배포는 사용자 확정 후 별도 진행 · 로컬 MVP는 업로드 금지)
 * · 방문 통계는 Google Analytics 4(GA4_ID) 익명 집계만 사용하며, 이름·생년월일·입력 번호·즐겨찾기 저장 내용은
 *   GA4로 전송하지 않습니다(app.js의 gaEvent 화이트리스트 4종: slot_spin · saju_generate · dream_convert · favorite_check).
 * · 로그인·결제·광고·GTM 컨테이너 없음. 이름·생년월일은 브라우저 안에서만 계산됩니다.
 */
window.LOTTOCHECKMATE_CONFIG = {
  SITE_NAME: "로또체크메이트",
  SITE_NAME_EN: "LottoCheckMate",
  SITE_TAGLINE: "로또 6/45 당첨결과·슬롯 추천·사주 오행·실수령 계산을 한 곳에서",

  /* 배포 전 실제 주소로 설정 (예: "https://내도메인") — 비워 두면 canonical/og:url 미설정 */
  SITE_URL: "https://bodyengineerskr-sudo.github.io/lottocheckmate",

  /* Google Analytics 4 측정 ID (gtag.js 직접 탑재 · GTM 컨테이너 사용 안 함) */
  GA4_ID: "G-EKQPWF3TRC",

  /* 다음 추첨 기본값 (동행복권 공식 일정 기준) */
  NEXT_DRAW: {
    round: 1257,
    date: "2027-01-02",
    weekday: "토",
    time: "20:35",
    tz: "KST"
  },

  /* 온라인 수령 개편 시행 회차 (2026-12-23 동행복권 발표) */
  ONLINE_CLAIM_FROM_ROUND: 1258,
  ONLINE_CLAIM_FROM_DATE: "2027-01-09",

  /* 이 기기(localStorage)에만 저장되는 키 이름 */
  STORAGE_KEYS: {
    THEME: "lcm_theme",
    SLOT_HISTORY: "lcm_slot_history",
    FAVORITES: "lcm_favorites"
  }
};
