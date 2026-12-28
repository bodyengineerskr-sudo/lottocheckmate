# 로또체크메이트 (LottoCheckMate)

로또 6/45 공개 당첨정보와 번호 조합·세금·수령 가이드를 제공하는 **무료 비공식 정보·재미 서비스**의 정적 웹앱입니다.
**순수 로컬 · $0 · 서버 없음 · 외부 폰트/CDN 0개 · 외부 스크립트는 GA4 gtag.js(G-EKQPWF3TRC) 1개만.**
방문 통계는 Google Analytics 4 익명 집계만 사용하며, 이름·생년월일·입력 번호·즐겨찾기 저장 내용은 GA4로 전송하지 않습니다.

- 확정 브랜드명: **로또체크메이트** (영문 **LottoCheckMate**)
- 라이브 주소: https://bodyengineerskr-sudo.github.io/lottocheckmate/ (GitHub Pages · HTTPS · $0)
- 저장소: `bodyengineerskr-sudo/lottocheckmate`
- 배포 파일: 정적 웹앱 + `.nojekyll` (로컬 검증 스크립트 `tests/`는 배포 제외)

## 파일 구성

| 파일 | 설명 |
|---|---|
| `index.html` | 5개 탭 — 당첨결과(`#draws`) · 슬롯 추천(`#slot`) · 사주·띠(`#saju`) · 실수령 계산기(`#tax`) · 수령방법·가이드(`#guide`) + 헤더 ⭐ 즐겨찾기 모달 + 법적 띠 바로 아래 8개 퀵 바로가기(`#quick-nav`) + SEO 메타·JSON-LD(WebApplication·FAQPage 6문항) |
| `legal.html` | 서비스 소개 · 비공식 면책 · 개인정보처리방침(로컬 전용) · 이용약관 · 청소년 보호·1336 · 데이터 출처 |
| `styles.css` | 라이트/다크 테마(토큰 기반 · 주식메이트 `styles.css`와 동일한 패밀리 토큰), 390px 모바일 우선, 로또 공식 볼 색상군(1~10 골드·11~20 파랑·21~30 빨강·31~40 회색·41~45 초록 — 볼만 컬러 포인트) |
| `app.js` | 탭 전환·퀵 바로가기, 당첨결과·내 번호 대조, 슬롯 릴 애니메이션(Web Audio·prefers-reduced-motion), 이미지 카드(Canvas PNG), 기록 보관(localStorage), 사주 UI, 세금 UI, D-Day UI, 브랜드 동적 바인딩 + **다음 추첨 실시간 KST 카운트다운**, **⭐ 즐겨찾기 저장함·즐겨찾기 모달**, **최근 10회 실측 통계·1등까지 평균 몇 년 계산기**, **꿈해몽 44종 번호 변환기**, **1등 실수령 인생 환산기** |
| `calc.js` | 순수 계산 로직 — 세금, 등수 판정, 사주/오행/60갑자, 결정론적 사주 5게임, 슬롯 5게임(분산·고정수·제외수), 통계, 지급기한 D-Day + 꿈해몽 44종 시드 번호, 최근 10회 실측 통계, 1등까지 평균 몇 년, 다음 추첨 KST 카운트다운, 실수령 인생 환산 |
| `data/config.js` | `SITE_NAME` · `SITE_NAME_EN` · `SITE_TAGLINE` · `SITE_URL` · `GA4_ID`(G-EKQPWF3TRC) · `NEXT_DRAW` · localStorage 키 |
| `data/draws.js` | 1247~1256회 실측 당첨 데이터 + 다음 추첨(1257회 · 2027-01-02 토 20:35 KST) — 주간 자동 갱신 시 이 파일만 갱신 |
| `scripts/update_draws.py` | 주간 회차 자동 갱신 스크립트 — Python 표준 라이브러리만(0원 · 의존성 0개). 동행복권 공식 JSON 확인 → 병합·검증 후 원자적 교체, 실패 시 기존 파일 100% 보존 + exit 0, `--dry-run`/`--mock-json` 지원 |
| `.github/workflows/update-lotto.yml` | GitHub Actions 주간 자동 확인(매주 토 21:10 KST · `cron: '10 12 * * 6'`) + `workflow_dispatch` 수동 실행 · 변경 시에만 commit·push |
| `assets/og-card.png` | 1200×630 OG 카드 |
| `assets/favicon.svg`, `assets/icon.svg` | 파비콘·앱 아이콘 |
| `manifest.json`, `robots.txt`, `sitemap.xml` | 정적 PWA/SEO 파일 (`https://bodyengineerskr-sudo.github.io/lottocheckmate` 치환 대기) |
| `tests/verify_lottoguide.py` | 로컬 자동 검증 (정적 스캔 + calc 단위 검증 + Playwright 390/1280 라이트/다크) |

## 브랜드명 바꾸기

`data/config.js`의 아래 세 값만 고치면 `index.html`·`legal.html`의 `data-site-name` / `data-site-name-en` / `data-site-tagline` 요소와 `document.title`, `og:site_name`, `og:title`, `twitter:title`이 자동으로 바뀝니다. (`manifest.json`·`og-card.png`·`sitemap.xml`은 배포 전 함께 갱신)

```js
SITE_NAME: "로또체크메이트",
SITE_NAME_EN: "LottoCheckMate",
SITE_TAGLINE: "로또 6/45 당첨결과·슬롯 추천·사주 오행·실수령 계산을 한 곳에서",
```

## v2 트래픽 폭발 4종 + ⭐ 즐겨찾기 2종 + 퀵 바로가기 + 가이드 카드

- **⭐ 헤더 즐겨찾기 버튼(`#fav-open`)** → `#modal-bookmark` 모달: PC(`Windows/Linux: Ctrl + D` · `Mac: Cmd(⌘) + D`)·모바일(`Android Chrome: 메뉴(⋮) → 홈 화면에 추가` · `iPhone Safari: 공유(□↑) → 홈 화면에 추가`) 안내 + `[현재 주소 복사]` + 정직 고지.
- **⭐ 내 번호 즐겨찾기 저장함(`#fav-panel`, localStorage `lcm_favorites` · 최대 50세트)** — 슬롯 5게임·사주 5게임·꿈해몽 결과에서 게임별/전체 저장, 메모 라벨(선택), 삭제, `[저장한 번호 한 번에 채점]` → 최근 10회 대조 최고 등수 배지(미당첨 포함).
- **📺 다음 추첨 실시간 카운트다운(`#next-draw-countdown`)** — `Asia/Seoul` KST 고정 `D-N일 HH:MM:SS` 매초 갱신, 추첨 후 자동 다음 주 토요일 20:35 회차 계산.
- **😱 1등 되면 뭐 하지? 실수령 인생 환산기(`#dream-calc`)** — 실수령 계산기와 자동 연동(기본 1256회 1등 1,380,736,960원 → 연봉 5,000만 원 기준 약 27.6년치 · 월 생활비 500만 원 기준 약 23.0년 · 세후 국밥 138,073그릇 · 연 3.5% 예금 월 이자 세전 4,027,149원/세후 3,406,968원) + `[환산 결과 카드 복사]`.
- **🌙 꿈해몽 키워드 44종 → 회차별 번호 변환기(`#dream-panel`)** — 검색·인기 칩 10종·회차 선택, 같은 꿈+같은 회차 동일 6번호, 슬롯 연출·즐겨찾기 저장·복사.
- **📊 최근 10회(1247~1256회) 실측 출현 통계 + 1등까지 평균 몇 년 계산기(`#stats-card`)** — 최다 TOP 5(16·23 4회, 14·18·45 3회), 미출현 7개(3·7·13·17·26·30·37), 홀 29(48.3%)·짝 31(51.7%), 번호대 9·16·14·12·9 / 주당 5,000원 → 260게임 → 약 31,327년 · 총 기대 소요비 약 81.45억 원.
- **퀵 바로가기(`#quick-nav`)** — 법적 띠 바로 아래 8개 버튼(당첨결과·슬롯 5게임·사주·띠·꿈해몽·실수령·인생환산·수령가이드·저장함), 390px 4×2 · 1280px 8열 1줄.
- **가이드 카드 2종** — `#buy-time-card`(판매시간·토요일 20:00 마감·모바일 웹 구매 2026-02-09·복똑방은 직접 결제 불가·인터넷 한도 5,000원·훼손 복권 기준), `#store-find-card`(1256회 1등 자동 12·수동 2·반자동 1, 공식 배출점·네이버지도 링크).

## v21 배포 전 4대 보완

1. **인생 환산기 가정 기준 명시(`#dream-calc-assumptions`)** — `#dream-calc` 카드 하단 12px `--muted`/`--surface-2` 박스: `가정 기준: 세후 연봉 5,000만 원 · 월 생활비 500만 원 · 국밥 10,000원 · 예금 연 3.5% 세후(이자소득세 15.4% 제외)`. 연봉·월 생활비 입력값을 바꾸면 가정 기준 금액도 실시간 연동되고, `[📋 환산 결과 카드 복사]` 공유 텍스트에도 가정 기준 한 줄이 포함됩니다.
2. **복똑방·모바일 구매 조건 한 줄 분리(`#buy-time-card`)** — 한 줄 요약(`#buy-mobile-summary`) + `#buy-condition-table` 표로 정리: 복똑방 앱은 QR·모바일 슬립 보조용으로 직접 결제 불가, 동행복권 모바일 웹 구매는 평일(월~금) 06:00~24:00 · 주말(토·일) 불가 · PC 합산 1회차 5,000원 한도(구매 전 공식 화면에서 당일 가능 여부 확인).
3. **주간 회차 자동 갱신 구조** — `scripts/update_draws.py` + `.github/workflows/update-lotto.yml` + `#draw-update-note` 출처 줄 안내(아래 섹션).
4. **법적·애드센스 방어 문구 배지(`.defense-note`)** — `#dream-panel`(꿈해몽 변환기) 하단과 `#dream-calc`(인생 환산기) 하단에 고정: `재미·참고용(당첨 보장 없음) · 만 19세 미만 구매 불가 · 도박 문제 상담 1336`.

## 주간 회차 자동 갱신 (GitHub Actions · 0원)

- 워크플로 `.github/workflows/update-lotto.yml`: `schedule: cron '10 12 * * 6'`(매주 토요일 **21:10 KST** = UTC 12:10) + `workflow_dispatch`(Actions 탭 수동 즉시 실행 버튼), `permissions: contents: write`.
- 동작: `python3 scripts/update_draws.py` → 최신 회차+1부터 동행복권 공식 JSON(`https://www.dhlottery.co.kr/common.do?method=getLottoNumber&drwNo={N}`) 확인 → `returnValue == "success"` 회차만 `data/draws.js`에 병합(최신 10회 유지, 공식 JSON에 없는 `auto`/`manual`/`semi`와 2~5등은 `null` 유지, 지어내지 않음) → JS 리터럴·JSON 구조 검증 통과 시에만 원자적 교체 → `data/draws.js` 변경이 있을 때만 commit·push(GitHub Pages 자동 재배포).
- 미발표(`fail`)·점검·네트워크 오류·검증 실패 시 기존 `data/draws.js` **100% 보존 + exit 0**(시끄러운 실패 알림 없음).
- **정직 고지**: 실제 동행복권 엔드포인트가 해외 GitHub Actions IP에서 차단·점검될 수 있습니다. 그 경우 워크플로는 조용히 끝나고 회차가 반영되지 않으니, Actions 실행 로그를 확인한 뒤 국내 PC에서 아래 수동 명령을 실행하거나 공식 누리집에서 직접 확인하세요.
- **수동 업데이트 1줄 명령**:
  ```bash
  python3 scripts/update_draws.py
  ```
- 로컬 테스트(실제 `data/draws.js`는 수정하지 않음):
  ```bash
  python3 scripts/update_draws.py --mock-json mock.json --dry-run
  ```
- `#draws` 출처 줄 안내: `회차 갱신: GitHub Actions 주간 자동 확인(토 21:10 KST) · 미반영 시 동행복권 공식 확인`.

## v22 GA4·모바일 2줄 카드 당첨표·SEO 가이드 4편

- **GA4 `G-EKQPWF3TRC` 직접 탑재(gtag.js · GTM 컨테이너 금지)**: `index.html`·`legal.html`·`guides/*.html` 4편 `<head>`에 공식 gtag.js 스니펫, `data/config.js`에 `GA4_ID` 기록. `legal.html` 개인정보처리방침에 “방문 통계 분석을 위해 Google Analytics 4(G-EKQPWF3TRC)를 사용하며, 이름·생년월일·입력 번호·즐겨찾기 저장 내용은 GA4로 전송하지 않습니다.” 고지.
- **핵심 퍼널 4종만 PII 0건**: `app.js`의 `gaEvent` 화이트리스트(`slot_spin` · `saju_generate` · `dream_convert` · `favorite_check`)만 `gtag('event', ...)`로 전송하고, 매개변수는 `spread`·`round`·`has_hour`·`count` 네 개 키만 허용합니다(이름·생년월일·입력 번호·꿈 키워드·즐겨찾기 내용 전송 금지).
- **모바일 390px 당첨표 2줄 카드 행**: `#draw-history-table`을 720px 이하에서 가로 스크롤 없이 회차·추첨일·1등 당첨금·게임 수(1줄) + 6개 볼 + `+` 보너스 볼 8px 간격(2줄)로 표시.
- **SEO 가이드 4편(`guides/*.html`)**: ① `lotto-winning-claim-guide.html`(당첨금 수령방법·1258회 온라인 수령·NH농협 본점·지역 농·축협 불가·페이코 복권지갑·지급기한 1년) ② `lotto-tax-calculator-guide.html`(세금·실수령 계산법·1256회 1등 20.1억→13.8억 실측·200만 원 비과세/22%/33% 누진·10년 증여재산 공제) ③ `lotto-buy-time-mobile-guide.html`(판매시간·토요일 20:00 마감·20:35 추첨·모바일 웹 2026-02-09 시행·복똑방 직접 결제 불가·훼손 복권) ④ `lotto-dream-numbers-guide.html`(꿈해몽 번호 모음 44종·돼지꿈·똥꿈·조상꿈·불꿈·뱀꿈·`#saju` 변환기 직행). 각 페이지 고유 title(≤55자)·description(120~155자)·canonical·og:image·JSON-LD FAQPage 3문항 + 메인 `#guide` 탭 `#seo-guides` 카드 4장.
- **`sitemap.xml` 6 URLs**: `index.html` · `legal.html` · `guides/*.html` 4편(`https://bodyengineerskr-sudo.github.io/lottocheckmate` 토큰 → 스테이징에서 절대 URL 치환).

## 검증 실행

```bash
python3 cashcow/platform_lottoguide/tests/verify_lottoguide.py
```

- 정적 스캔: 법적 필수 문구(헤더 배지·생성기 아래·푸터·legal), 금지 문구 0건, 외부 리소스 태그 0건(GA4 gtag.js 1개만 화이트리스트), 플레이스홀더 도메인 0건, GA4 스니펫·GTM- 0건·config GA4_ID·가이드 4편 메타/JSON-LD·sitemap 6 URLs
- 계산 검증: 세금(1256회 1~5등·1255회 2·3등·경계값), 사주 결정론적 시드, 슬롯 분산 모드, D-Day
- 브라우저 검증: Playwright headless Chromium — 390px·1280px 라이트/다크, 콘솔·페이지 에러 0, 외부 네트워크 요청 0(GA4 `googletagmanager.com`/`google-analytics.com`만 mock 처리), 가로 넘침 0
- v21 검증: 가정 기준 기본 문구·실시간 연동·복사 텍스트, `.calc-assumptions` 12px/`--muted`/`--surface-2`, 방어 문구 배지 2곳(`#dream-panel`·`#dream-calc`), `#buy-mobile-summary`·`#buy-condition-table` 4행 일치, `#draw-update-note`, `update-lotto.yml` YAML 문법·cron·권한, `update_draws.py` 1257회 가상 mock 병합·`--dry-run`·미발표/네트워크/깨진 JSON/검증 실패 롤백(실제 `data/draws.js` 1256회 무수정)
- 스크린샷: `scratch/platform_shots/lotto_{draws_390_light,slot_390_light,slot_390_dark,saju_390_light,guide_1280_light}.png` + v2 4장 `lotto_v2_{draws_stats_390_light,dream_390_light,lifecalc_390_dark,favmodal_390_light}.png` + v21 3장 `lotto_v21_lifecalc_390_light.png`, `lotto_v21_buytime_390_light.png`, `lotto_v21_tax_full_390_light.png` + v22 2장 `lotto_v22_history_390_light.png`, `lotto_v22_guide_seo_390_light.png`
- v22 검증: GA4 gtag 요청·config·이벤트 4종 dataLayer 확인(PII 0건), 390px 전 테이블 가로 넘침 0(`#draw-history-table` 2줄 카드 행 + `+` 8px), 가이드 4편 390/1280 라이트/다크 렌더·FAQ·CTA, `scratch/lottocheckmate_deploy/` 스테이징 `https://bodyengineerskr-sudo.github.io/lottocheckmate` 0건·manifest SHA-256 일치

## 개인정보·법적 가드레일

- 이름·생년월일·번호 입력값은 **브라우저 메모리에서만** 계산되며 저장·전송하지 않습니다. 방문 통계는 GA4 익명 집계만 사용하며, 이름·생년월일·입력 번호·즐겨찾기 저장 내용은 GA4로 전송하지 않습니다.
- localStorage에는 테마(`lcm_theme`), 사용자가 **[내 기록 보관]**을 누른 경우에만 슬롯 5게임(`lcm_slot_history`, 최대 20건), 사용자가 **[⭐ 즐겨찾기 저장]**을 누른 경우에만 저장한 번호·출처·메모·시각(`lcm_favorites`, 최대 50세트)이 저장됩니다.
- 헤더 배지·생성기 아래·푸터·`legal.html`에 비공식 면책·독립 시행·청소년 보호·1336 문구를 고정 표기합니다.
- 복권 구매·판매 중개, 유료 결제, 동행복권·정부기관 공식 로고·상징, 공식 서비스 사칭은 포함하지 않습니다.

## 데이터 원칙

- 1256회: 동행복권 공식 발표 실측치(1~5등 당첨금·게임 수·총액·총 판매액·1등 구매방식 자동 12·수동 2·반자동 1).
- 1255회: 1~5등 모두 정확한 원 단위 실측치(1등 2,038,660,849×14, 2등 65,162,676×73, 3등 1,456,484×3,266, 4등 50,000×165,982, 5등 5,000×2,604,574).
- 1254·1253회: 1등 당첨금·게임 수만 확인. 1252~1247회: 번호·보너스만 확인.
- 확인되지 않은 금액은 추정하지 않고 `—` / “공식 발표 확인”으로 표시합니다.

## 배포 전 체크리스트 (사용자 확정 후)

1. `data/config.js`의 `SITE_URL`을 실제 주소로 설정 (설정 시 canonical·og:url 자동 반영)
2. `robots.txt`·`sitemap.xml`의 `https://bodyengineerskr-sudo.github.io/lottocheckmate`을 실제 주소로 일괄 치환
3. GitHub 새 저장소 `lottocheckmate`와 GitHub Pages(HTTPS) 연결, `.nojekyll` 추가
4. GA4 측정 ID `G-EKQPWF3TRC` gtag.js는 이미 탑재됨(2026-12-28) — 외부 요청은 `googletagmanager.com`·`google-analytics.com` 2개 도메인만 허용
5. 구글 서치콘솔·빙·네이버 서치어드바이저 등록, `og:image` 절대 URL 확인
