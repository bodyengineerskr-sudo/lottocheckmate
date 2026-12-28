#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""로또체크메이트 — 동행복권 공식 JSON 주간 회차 자동 갱신 (Python 표준 라이브러리만 · 0원 · 의존성 0개)

- 공식 엔드포인트: https://www.dhlottery.co.kr/common.do?method=getLottoNumber&drwNo={N}
- data/draws.js 의 최신 회차(max_draw) 다음 번호(max_draw + 1)부터 차례로 확인해
  returnValue == "success" 인 회차를 data/draws.js 에 추가합니다.
- 최신 10회만 유지하며, 공식 JSON에 없는 auto/manual/semi 와 2~5등 당첨금은
  null 로 두고 지어내지 않습니다. (1등만 firstWinamnt·firstPrzwnerCo·firstAccumamnt·totSellamnt 반영)
- 생성한 파일의 JS 리터럴 문법(JSON 파싱)과 데이터 구조(회차 연속성·번호 6개·보너스·날짜·NEXT_DRAW)를
  검증한 뒤에만 원자적으로(임시 파일 → os.replace) 덮어씁니다.
- 실패 / 점검 / 미발표(returnValue != "success") / 네트워크 오류 / 검증 실패 시
  기존 파일을 100% 보존하고 exit 0 으로 조용히 종료합니다(시끄러운 실패 알림 방지).

옵션
  --data-file PATH   대상 draws.js 경로 (기본: scripts/../data/draws.js)
  --mock-json PATH   네트워크 대신 로컬 JSON 응답 파일 사용 (로컬 단위 테스트용)
  --dry-run          병합·검증만 수행하고 파일을 쓰지 않음
  --timeout SEC      HTTP 요청 타임아웃(초), 기본 10
"""
import argparse
import datetime
import json
import os
import re
import sys
import tempfile
import urllib.request

ENDPOINT = "https://www.dhlottery.co.kr/common.do?method=getLottoNumber&drwNo={drw_no}"
MAX_DRAWS = 10
MAX_NEW_PER_RUN = 10
DEFAULT_DATA_FILE = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "draws.js"
)
WEEKDAYS_KO = ["월", "화", "수", "목", "금", "토", "일"]
USER_AGENT = "Mozilla/5.0 (compatible; LottoCheckMate-draws-updater/1.0)"


class NetworkError(Exception):
    """네트워크/점검/모의 오류처럼 응답을 받지 못한 경우 (기존 파일 보존)."""


def log(msg):
    print(msg, flush=True)


# ---------------------------------------------------------------- JS 리터럴 입출력
def extract_assignment(text, name, open_ch, close_ch):
    """`window.<name> = <open_ch> ... <close_ch>` 리터럴을 괄호 균형으로 추출."""
    m = re.search(r"window\." + re.escape(name) + r"\s*=\s*", text)
    if not m:
        return None, None
    start = m.end()
    if start >= len(text) or text[start] != open_ch:
        return None, None
    depth = 0
    in_str = False
    esc = False
    i = start
    while i < len(text):
        ch = text[i]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
        else:
            if ch == '"':
                in_str = True
            elif ch == open_ch:
                depth += 1
            elif ch == close_ch:
                depth -= 1
                if depth == 0:
                    return text[start:i + 1], m.start()
        i += 1
    return None, None


def js_literal_to_json(js):
    """draws.js 의 JS 객체 리터럴(숫자 키 1: { ... } 포함)을 엄격한 JSON 텍스트로 변환."""
    out = []
    i = 0
    n = len(js)
    in_str = False
    esc = False
    while i < n:
        ch = js[i]
        if in_str:
            out.append(ch)
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            out.append(ch)
            i += 1
            continue
        # 객체 키(숫자 1: · 식별자 round: 등)는 큰따옴표로 감쌈 — 값은 그대로 둠
        if ch.isalnum() or ch in "_$":
            j = i
            while j < n and (js[j].isalnum() or js[j] in "_$"):
                j += 1
            k = j
            while k < n and js[k] in " \t\r\n":
                k += 1
            if k < n and js[k] == ":":
                p = i - 1
                while p >= 0 and js[p] in " \t\r\n":
                    p -= 1
                if p >= 0 and js[p] in "{,":
                    out.append('"' + js[i:j] + '"')
                    i = j
                    continue
            out.append(js[i:j])
            i = j
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def strict_json_loads(text):
    def _bad_constant(x):
        raise ValueError("non-JSON constant: %s" % x)

    return json.loads(text, parse_constant=_bad_constant)


def parse_draws_js(text):
    """draws.js 텍스트 → (draws list, next_draw dict, header comment text). 실패 시 ValueError."""
    arr_js, arr_start = extract_assignment(text, "LOTTO_DRAWS", "[", "]")
    nxt_js, _nxt_start = extract_assignment(text, "LOTTO_NEXT_DRAW", "{", "}")
    if arr_js is None:
        raise ValueError("window.LOTTO_DRAWS 배열을 찾지 못했습니다")
    draws = strict_json_loads(js_literal_to_json(arr_js))
    nxt = strict_json_loads(js_literal_to_json(nxt_js)) if nxt_js is not None else None
    header = text[:arr_start] if arr_start is not None else ""
    return draws, nxt, header


def _scalar_js(v):
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, str):
        return json.dumps(v, ensure_ascii=False)
    if isinstance(v, (int, float)):
        return json.dumps(v)
    raise TypeError("unsupported scalar: %r" % (v,))


def _key_js(k):
    k = str(k)
    if re.fullmatch(r"\d+", k) or re.fullmatch(r"[A-Za-z_$][A-Za-z0-9_$]*", k):
        return k
    return json.dumps(k, ensure_ascii=False)


def js_dumps(v, level=0):
    """draws.js 와 같은 스타일의 JS 리터럴 직렬화(키는 따옴표 없이, 숫자 배열은 한 줄)."""
    if isinstance(v, dict):
        if not v:
            return "{}"
        values = list(v.values())
        if all(not isinstance(x, (dict, list)) for x in values) and (level >= 2 or len(v) <= 3):
            return "{ " + ", ".join(
                "%s: %s" % (_key_js(k), _scalar_js(x)) for k, x in v.items()
            ) + " }"
        ind = "  " * (level + 1)
        parts = ["%s%s: %s" % (ind, _key_js(k), js_dumps(x, level + 1)) for k, x in v.items()]
        return "{\n" + ",\n".join(parts) + "\n" + "  " * level + "}"
    if isinstance(v, list):
        if not v:
            return "[]"
        if all(not isinstance(x, (dict, list)) for x in v):
            return "[" + ", ".join(_scalar_js(x) for x in v) + "]"
        ind = "  " * (level + 1)
        parts = [ind + js_dumps(x, level + 1) for x in v]
        return "[\n" + ",\n".join(parts) + "\n" + "  " * level + "]"
    return _scalar_js(v)


# ---------------------------------------------------------------- 데이터 검증
def _is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def validate_draw(d):
    errs = []
    if not isinstance(d, dict):
        return ["draw is not an object"]
    if not _is_int(d.get("round")) or d["round"] <= 0:
        errs.append("round must be a positive int")
    date_s = d.get("date")
    try:
        if (
            not isinstance(date_s, str)
            or len(date_s) != 10
            or datetime.date.fromisoformat(date_s).isoformat() != date_s
        ):
            errs.append("date must be YYYY-MM-DD")
    except ValueError:
        errs.append("date must be YYYY-MM-DD")
    nums = d.get("numbers")
    if (
        not isinstance(nums, list)
        or len(nums) != 6
        or not all(_is_int(x) and 1 <= x <= 45 for x in nums)
        or len(set(nums)) != 6
        or nums != sorted(nums)
    ):
        errs.append("numbers must be 6 sorted distinct ints in 1..45")
    bonus = d.get("bonus")
    if not (_is_int(bonus) and 1 <= bonus <= 45):
        errs.append("bonus must be an int in 1..45")
    elif isinstance(nums, list) and bonus in nums:
        errs.append("bonus must differ from numbers")
    ts = d.get("totalSales")
    if ts is not None and not (_is_int(ts) and ts >= 0):
        errs.append("totalSales must be null or non-negative int")
    prizes = d.get("prizes")
    if prizes is not None:
        if not isinstance(prizes, dict):
            errs.append("prizes must be null or object")
        else:
            for k, p in prizes.items():
                if str(k) not in ("1", "2", "3", "4", "5"):
                    errs.append("prizes key invalid: %r" % (k,))
                    continue
                if p is None:
                    continue
                if not isinstance(p, dict):
                    errs.append("prizes[%s] must be null or object" % k)
                    continue
                if not (_is_int(p.get("amount")) and p["amount"] >= 0):
                    errs.append("prizes[%s].amount invalid" % k)
                if not (_is_int(p.get("games")) and p["games"] >= 0):
                    errs.append("prizes[%s].games invalid" % k)
                if p.get("total") is not None and not (_is_int(p["total"]) and p["total"] >= 0):
                    errs.append("prizes[%s].total invalid" % k)
                for f in ("auto", "manual", "semi"):
                    if f in p and p[f] is not None and not (_is_int(p[f]) and p[f] >= 0):
                        errs.append("prizes[%s].%s invalid" % (k, f))
    return errs


def validate_dataset(draws, next_draw, max_draws=MAX_DRAWS):
    errs = []
    if not isinstance(draws, list) or not draws:
        return ["LOTTO_DRAWS must be a non-empty array"]
    if len(draws) > max_draws:
        errs.append("LOTTO_DRAWS keeps at most %d rounds (got %d)" % (max_draws, len(draws)))
    for idx, d in enumerate(draws):
        for e in validate_draw(d):
            errs.append("LOTTO_DRAWS[%d]: %s" % (idx, e))
    rounds = [d.get("round") for d in draws if isinstance(d, dict)]
    if rounds and all(_is_int(r) for r in rounds):
        for a, b in zip(rounds, rounds[1:]):
            if a != b + 1:
                errs.append("rounds must be descending and contiguous (%s -> %s)" % (a, b))
        if len(set(rounds)) != len(rounds):
            errs.append("duplicate rounds")
    if not isinstance(next_draw, dict):
        errs.append("LOTTO_NEXT_DRAW must be an object")
    elif draws and isinstance(draws[0], dict) and _is_int(draws[0].get("round")):
        latest = draws[0]
        exp_round = latest["round"] + 1
        if next_draw.get("round") != exp_round:
            errs.append("LOTTO_NEXT_DRAW.round must be %d (got %r)" % (exp_round, next_draw.get("round")))
        try:
            latest_d = datetime.date.fromisoformat(latest["date"])
            exp_d = latest_d + datetime.timedelta(days=7)
            if next_draw.get("date") != exp_d.isoformat():
                errs.append("LOTTO_NEXT_DRAW.date must be %s (got %r)" % (exp_d.isoformat(), next_draw.get("date")))
            if next_draw.get("weekday") != WEEKDAYS_KO[exp_d.weekday()]:
                errs.append("LOTTO_NEXT_DRAW.weekday must match %s" % exp_d.isoformat())
        except Exception:
            errs.append("cannot compute next draw date from latest draw")
        if next_draw.get("time") != "20:35" or next_draw.get("tz") != "KST":
            errs.append("LOTTO_NEXT_DRAW time/tz must be 20:35 KST")
    return errs


def validate_output_text(text):
    errs = []
    if "</" in text:
        errs.append("output must not contain '</'")
    if text.count("window.LOTTO_DRAWS") != 1 or text.count("window.LOTTO_NEXT_DRAW") != 1:
        errs.append("assignments must appear exactly once")
    try:
        draws, nxt, _ = parse_draws_js(text)
    except Exception as e:
        return errs + ["parse failed: %s" % e]
    errs.extend(validate_dataset(draws, nxt))
    return errs


# ---------------------------------------------------------------- 공식 응답 → draw 객체
def official_to_draw(resp):
    """동행복권 getLottoNumber 성공 응답 → draws.js draw 객체. 공식 JSON에 없는 값은 null."""
    if not isinstance(resp, dict) or resp.get("returnValue") != "success":
        return None
    try:
        drw = int(resp["drwNo"])
        nums = sorted(int(resp["drwtNo%d" % i]) for i in range(1, 7))
        bonus = int(resp["bnusNo"])
        date_s = str(resp["drwNoDate"]).strip()
        first_amount = int(resp.get("firstWinamnt") or 0)
        first_games = int(resp.get("firstPrzwnerCo") or 0)
        first_total = int(resp.get("firstAccumamnt") or 0)
        total_sales = int(resp.get("totSellamnt") or 0)
    except (KeyError, TypeError, ValueError):
        return None
    if first_total <= 0 and first_amount > 0 and first_games > 0:
        first_total = first_amount * first_games
    if first_amount > 0 and first_games > 0:
        p1 = {
            "amount": first_amount,
            "games": first_games,
            "total": first_total,
            "auto": None,   # 공식 JSON(getLottoNumber)에 없음 — 지어내지 않음
            "manual": None,
            "semi": None,
        }
    else:
        p1 = None
    return {
        "round": drw,
        "date": date_s,
        "numbers": nums,
        "bonus": bonus,
        "totalSales": total_sales if total_sales > 0 else None,
        "prizes": {
            "1": p1,
            "2": None,   # 공식 JSON에 2~5등 정보 없음 — null 유지
            "3": None,
            "4": None,
            "5": None,
        },
    }


def build_draws_js(draws, next_draw, header):
    rounds = [d["round"] for d in draws]
    min_r, max_r = min(rounds), max(rounds)
    if header and header.strip():
        new_header = re.sub(
            r"최근\s*\d+회\(\d+~\d+회\)",
            "최근 %d회(%d~%d회)" % (len(draws), min_r, max_r),
            header,
            count=1,
        )
    else:
        new_header = (
            "/*!\n"
            " * draws.js — 로또 6/45 최근 %d회(%d~%d회) 공개 당첨 데이터\n"
            " *\n"
            " * 출처: 동행복권 공식 발표 · GitHub Actions 주간 자동 갱신(scripts/update_draws.py)\n"
            " * · 공식 JSON에 없는 auto/manual/semi 및 2~5등 정보는 null로 두고 지어내지 않습니다.\n"
            " */\n" % (len(draws), min_r, max_r)
        )
    return (
        new_header.rstrip()
        + "\n"
        + "window.LOTTO_DRAWS = "
        + js_dumps(draws, 0)
        + ";\n\n"
        + "window.LOTTO_NEXT_DRAW = "
        + js_dumps(next_draw, 0)
        + ";\n"
    )


# ---------------------------------------------------------------- 응답 조회 (실제 / mock)
def fetch_official_round(round_no, timeout):
    url = ENDPOINT.format(drw_no=round_no)
    req = urllib.request.Request(
        url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
    return strict_json_loads(raw)


def load_mock_response(path, round_no):
    """mock JSON 형식:
    · {"1257": {공식 응답}}                — 회차 키 매핑
    · {"rounds": {"1257": {공식 응답}}}     — 회차 매핑 래퍼
    · {공식 응답 단일 객체(drwNo 포함)}      — 요청 회차와 같을 때만 사용
    · {"returnValue": "fail"}               — 미발표
    · {"error": "network"}                  — 네트워크 오류 모의
    지원하지 않는 회차/키는 미발표(fail)로 간주합니다.
    """
    with open(path, "r", encoding="utf-8") as f:
        raw = f.read()
    data = strict_json_loads(raw)
    if isinstance(data, dict) and isinstance(data.get("rounds"), dict):
        data = data["rounds"]
    if isinstance(data, dict):
        key = str(round_no)
        if isinstance(data.get(key), dict):
            item = data[key]
            if "error" in item and "returnValue" not in item:
                raise NetworkError("mock error: %s" % item.get("error"))
            return item
        if "error" in data and "returnValue" not in data:
            raise NetworkError("mock error: %s" % data.get("error"))
        if "returnValue" in data:
            drw = data.get("drwNo")
            if drw is None:
                return data
            try:
                if int(drw) == round_no:
                    return data
            except (TypeError, ValueError):
                pass
            return {"returnValue": "fail"}
        if data and all(str(k).isdigit() for k in data.keys()):
            return {"returnValue": "fail"}
    return {"returnValue": "fail"}


def write_atomic(path, content):
    """임시 파일에 쓰고 재검증한 뒤 os.replace 로 원자적 교체. 실패 시 원본 보존."""
    directory = os.path.dirname(os.path.abspath(path)) or "."
    fd, tmp_path = tempfile.mkstemp(prefix=".draws-", suffix=".tmp", dir=directory)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        with open(tmp_path, "r", encoding="utf-8") as f:
            if f.read() != content:
                raise IOError("임시 파일 내용 불일치")
        errs = validate_output_text(content)
        if errs:
            raise ValueError("; ".join(errs[:3]))
        os.replace(tmp_path, path)
    except Exception:
        try:
            os.remove(tmp_path)
        except OSError:
            pass
        raise


def run(args):
    data_path = os.path.abspath(args.data_file)
    try:
        with open(data_path, "r", encoding="utf-8") as f:
            original_text = f.read()
    except OSError as e:
        log("[update_draws] 기존 파일을 읽지 못했습니다 — 변경 없이 종료 (%s)" % e)
        return 0
    try:
        draws, cur_next, header = parse_draws_js(original_text)
        base_errs = validate_dataset(draws, cur_next)
        if base_errs:
            raise ValueError("; ".join(base_errs[:3]))
    except Exception as e:
        log("[update_draws] 기존 draws.js 구조 확인 실패 — 덮어쓰지 않고 종료 (%s)" % e)
        return 0

    max_round = max(d["round"] for d in draws)
    added = []
    stop_reason = "확인 종료"
    r = max_round + 1
    while len(added) < MAX_NEW_PER_RUN:
        try:
            if args.mock_json:
                resp = load_mock_response(args.mock_json, r)
            else:
                resp = fetch_official_round(r, args.timeout)
        except NetworkError as e:
            stop_reason = "네트워크/점검 오류: %s" % e
            break
        except Exception as e:
            stop_reason = "네트워크/응답 오류: %s: %s" % (type(e).__name__, e)
            break
        if not isinstance(resp, dict) or resp.get("returnValue") != "success":
            rv = resp.get("returnValue") if isinstance(resp, dict) else type(resp).__name__
            stop_reason = "%d회 미발표 또는 조회 실패 (returnValue=%s)" % (r, rv)
            break
        draw = official_to_draw(resp)
        if draw is None:
            stop_reason = "%d회 응답 형식 오류 — 반영하지 않음" % r
            break
        if draw["round"] != r:
            stop_reason = "drwNo 불일치: 요청 %d회 / 응답 %s회 — 반영하지 않음" % (r, draw["round"])
            break
        added.append(draw)
        r += 1

    if not added:
        log("[update_draws] 새 회차 없음 — 기존 data/draws.js 보존 (%s)" % stop_reason)
        return 0

    merged = sorted(list(draws) + added, key=lambda d: d["round"], reverse=True)[:MAX_DRAWS]
    latest = merged[0]
    try:
        latest_date = datetime.date.fromisoformat(latest["date"])
    except Exception:
        log("[update_draws] 최신 회차 날짜 형식 오류 — 기존 파일 보존")
        return 0
    next_date = latest_date + datetime.timedelta(days=7)
    next_draw = {
        "round": latest["round"] + 1,
        "date": next_date.isoformat(),
        "weekday": WEEKDAYS_KO[next_date.weekday()],
        "time": "20:35",
        "tz": "KST",
    }
    output_text = build_draws_js(merged, next_draw, header)
    out_errs = validate_output_text(output_text)
    if out_errs:
        log("[update_draws] 생성 파일 검증 실패 — 기존 파일 보존(롤백): %s" % "; ".join(out_errs[:5]))
        return 0

    added_rounds = ", ".join("%d회" % d["round"] for d in added)
    if args.dry_run:
        log(
            "[update_draws] DRY-RUN 검증 통과 — 반영 예정: %s · 최신 %d회 · 다음 추첨 %d회 %s (%s) · 기존 파일 미수정"
            % (added_rounds, latest["round"], next_draw["round"], next_draw["date"], next_draw["weekday"])
        )
        return 0

    try:
        write_atomic(data_path, output_text)
    except Exception as e:
        log("[update_draws] 저장 실패 — 기존 파일 보존(롤백): %s" % e)
        return 0
    log(
        "[update_draws] 반영 완료: %s · 최신 %d회 · 다음 추첨 %d회 %s (%s)"
        % (added_rounds, latest["round"], next_draw["round"], next_draw["date"], next_draw["weekday"])
    )
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="로또체크메이트 — 동행복권 공식 JSON 주간 회차 자동 갱신 (표준 라이브러리 전용)"
    )
    parser.add_argument("--data-file", default=DEFAULT_DATA_FILE, help="대상 draws.js 경로 (기본: data/draws.js)")
    parser.add_argument("--mock-json", default=None, help="네트워크 대신 읽을 로컬 JSON 응답 (단위 테스트용)")
    parser.add_argument("--dry-run", action="store_true", help="병합·검증만 수행하고 파일을 쓰지 않음")
    parser.add_argument("--timeout", type=float, default=10.0, help="HTTP 요청 타임아웃(초), 기본 10")
    args = parser.parse_args(argv)
    return run(args)


if __name__ == "__main__":
    sys.exit(main())
