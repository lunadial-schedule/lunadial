import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

// Node는 "@/" 별칭과 확장자 없는 경로를 모르므로 테스트에서만 src 아래 .ts 파일로 연결한다
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) {
      const url = new URL(`../../${specifier.slice(2)}.ts`, import.meta.url);
      if (existsSync(url)) return next(url.href, context);
    }
    return next(specifier, context);
  },
});

const { findKstYearByWeekday, formatKstShortDateWithWeekday, getKstDateKey, inferScheduleKstYear } = await import("../kst-date.ts");
const { parseWeekday, resolveExtractedDate } = await import("../extracted-date.ts");
const { getDraftDateRange, isDuplicateDraft, toStartTimeIso } = await import(
  "../../components/dashboard/ai-extraction/draft-utils.ts"
);

const DEC_31_2359 = getKstDateKey("2026-12-31T23:59:00+09:00");
const JAN_01_0001 = getKstDateKey("2027-01-01T00:01:00+09:00");

describe("inferScheduleKstYear (연도 추정)", () => {
  it("60일 전 이후에 처음 오는 날짜의 연도를 고른다", () => {
    const cases = [
      [12, 20, "2027-01-15", 2026],
      [1, 3, DEC_31_2359, 2027],
      [12, 31, JAN_01_0001, 2026],
      [1, 1, JAN_01_0001, 2027],
      [12, 31, DEC_31_2359, 2026],
      [6, 20, "2026-06-15", 2026],
      [5, 1, "2026-06-15", 2026],
      [12, 20, "2026-06-15", 2026],
      [9, 10, "2026-03-01", 2026],
      [4, 16, "2026-06-15", 2026], // 정확히 60일 전
      [4, 15, "2026-06-15", 2027], // 61일 전
      [11, 16, "2027-01-15", 2026], // 연도를 넘어 정확히 60일 전
      [11, 15, "2027-01-15", 2027], // 연도를 넘어 61일 전
    ];
    for (const [month, day, today, year] of cases) {
      assert.equal(inferScheduleKstYear(month, day, today), year, `${today} → ${month}/${day}`);
    }
  });

  it("2월 29일은 윤년만 고르고, 없는 날짜는 null이다", () => {
    assert.equal(inferScheduleKstYear(2, 29, "2028-02-20"), 2028);
    assert.equal(inferScheduleKstYear(2, 29, "2027-12-31"), 2028);
    assert.equal(inferScheduleKstYear(2, 29, "2026-02-20"), null);
    assert.equal(inferScheduleKstYear(2, 30, "2027-01-15"), null);
    assert.equal(inferScheduleKstYear(13, 1, "2027-01-15"), null);
  });
});

describe("요일 처리", () => {
  it("한글·한자·영문 표기를 0(일)..6(토)로 바꾼다", () => {
    const groups = [
      ["일", "일요일", "日", "日曜日", "Sun", "SUNDAY"],
      ["월", "(월)", "月", "Mon", "mon."],
      ["화", "火", "Tue", "Tues"],
      ["수", "水", "Wed", "We"],
      ["목", "木曜", "Thu", "Thurs."],
      ["금", " 금 요일 ", "金", "Fri", "ＦＲＩ"],
      ["토", "[토]", "土", "Sat", "Saturday"],
    ];
    groups.forEach((group, weekday) => {
      for (const text of group) assert.equal(parseWeekday(text), weekday, text);
    });
    for (const bad of [null, undefined, "", "T", "S", "월화", "평일", "monkey", 5]) {
      assert.equal(parseWeekday(bad), null, String(bad));
    }
  });

  it("작년·올해·내년 중 요일이 맞는 연도만 고른다", () => {
    assert.equal(findKstYearByWeekday(1, 1, 3, "2026-12-28"), 2025);
    assert.equal(findKstYearByWeekday(1, 1, 4, "2026-12-28"), 2026);
    assert.equal(findKstYearByWeekday(1, 1, 5, "2026-12-28"), 2027);
    assert.equal(findKstYearByWeekday(1, 1, 1, "2026-12-28"), null);
    assert.equal(findKstYearByWeekday(2, 30, 1, "2026-12-28"), null);
  });

  it("어떤 날짜든 세 후보의 요일이 서로 겹치지 않는다", () => {
    for (let year = 2024; year <= 2032; year++) {
      for (let ms = Date.UTC(year, 0, 1); ms < Date.UTC(year + 1, 0, 1); ms += 86_400_000) {
        const date = new Date(ms);
        const found = findKstYearByWeekday(date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCDay(), `${year}-06-15`);
        assert.equal(found, year);
      }
    }
  });
});

describe("resolveExtractedDate (AI가 읽은 날짜 처리)", () => {
  it("연도가 없으면 추정하고 확인 대상으로 표시한다", () => {
    const expected = { date: "2026-12-20", dateNote: "year_inferred" };
    assert.deepEqual(resolveExtractedDate({ year: null, month: 12, day: 20 }, "2027-01-15"), expected);
    assert.deepEqual(resolveExtractedDate({ month: "12", day: "20" }, "2027-01-15"), expected);
  });

  it("적힌 연도가 추정 연도와 같으면 표시하지 않는다", () => {
    const cases = [
      ["2027-01-15", 2026, 12, 20],
      ["2026-06-15", 2026, 12, 20],
      [DEC_31_2359, 2027, 1, 1],
      [DEC_31_2359, 2026, 12, 31],
      [JAN_01_0001, 2026, 12, 31],
      [JAN_01_0001, 2027, 1, 1],
    ];
    for (const [today, year, month, day] of cases) {
      const { date, dateNote } = resolveExtractedDate({ year, month, day }, today);
      assert.equal(date, `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
      assert.equal(dateNote, undefined, `${today} → ${date}`);
    }
  });

  it("적힌 연도가 추정 연도와 다르면 날짜는 그대로 두고 확인 대상으로 표시한다", () => {
    const cases = [
      ["2027-01-15", { year: 2025, month: 12, day: 20 }, "2025-12-20"],
      ["2027-01-15", { year: 2027, month: 12, day: 20 }, "2027-12-20"],
      ["2027-01-15", { year: 2023, month: 12, day: 20 }, "2023-12-20"],
      ["2026-06-15", { year: 2030, month: 6, day: 20 }, "2030-06-20"],
      [DEC_31_2359, { year: 2026, month: 1, day: 1 }, "2026-01-01"],
      [JAN_01_0001, { year: 2027, month: 12, day: 31 }, "2027-12-31"],
      ["2026-06-15", { year: 2024, month: 2, day: 29 }, "2024-02-29"],
    ];
    for (const [today, raw, date] of cases) {
      assert.deepEqual(resolveExtractedDate(raw, today), { date, dateNote: "year_far" }, `${today} → ${date}`);
    }
  });

  it("연도가 적혀 있으면 요일은 판단에 쓰지 않는다", () => {
    // 2025-12-20은 토요일, 2026-12-20은 일요일
    for (const weekday of [null, "토", "일", "월"]) {
      assert.deepEqual(resolveExtractedDate({ year: 2026, month: 12, day: 20, weekday }, "2027-01-15"), {
        date: "2026-12-20",
      });
      assert.deepEqual(resolveExtractedDate({ year: 2025, month: 12, day: 20, weekday }, "2027-01-15"), {
        date: "2025-12-20",
        dateNote: "year_far",
      });
    }
  });

  it("연도가 없으면 요일이 맞는 연도로 정하고 표시하지 않는다", () => {
    const cases = [
      [DEC_31_2359, 1, 1, "금", "2027-01-01"],
      ["2026-12-28", 1, 1, "(금)", "2027-01-01"],
      [JAN_01_0001, 12, 30, "수", "2026-12-30"],
      ["2027-01-15", 12, 20, "SUN", "2026-12-20"],
      ["2026-06-15", 6, 20, "土", "2026-06-20"],
      ["2026-06-15", 4, 15, "수요일", "2026-04-15"], // 추정 규칙이면 2027년이 되는 61일 전 날짜
      ["2027-12-31", 2, 29, "Tue", "2028-02-29"],
    ];
    for (const [today, month, day, weekday, date] of cases) {
      assert.deepEqual(resolveExtractedDate({ year: null, month, day, weekday }, today), { date }, `${today} → ${date}`);
    }
    // 위에서 쓴 요일이 실제 달력과 같은지 확인
    assert.equal(formatKstShortDateWithWeekday("2027-01-01"), "1/1(금)");
    assert.equal(formatKstShortDateWithWeekday("2026-12-30"), "12/30(수)");
  });

  it("요일이 없거나, 읽을 수 없거나, 어느 연도와도 맞지 않으면 추정하고 표시한다", () => {
    // 1/1은 2025년 수, 2026년 목, 2027년 금요일이라 월요일과 맞는 후보가 없다
    for (const weekday of [null, undefined, "", "??", "월"]) {
      assert.deepEqual(resolveExtractedDate({ year: null, month: 1, day: 1, weekday }, "2026-12-28"), {
        date: "2027-01-01",
        dateNote: "year_inferred",
      });
    }
  });

  it("연·월·일·요일이 모두 없으면 추출한 날짜를 쓴다", () => {
    assert.deepEqual(resolveExtractedDate({}, DEC_31_2359), { date: "2026-12-31" });
    assert.deepEqual(resolveExtractedDate({ year: null, month: null, day: null, weekday: "" }, JAN_01_0001), {
      date: "2027-01-01",
    });
  });

  it("없는 날짜나 잘못된 값은 비운다", () => {
    const invalid = [
      { year: 2027, month: 2, day: 29 },
      { year: null, month: 2, day: 30 },
      { year: 2027, month: 13, day: 1 },
      { year: 26, month: 12, day: 20 },
      { year: 2027, month: null, day: 3 },
      { year: 2027, month: "미정", day: 3 },
      { month: null, day: null, weekday: "금" },
      { month: null, day: null, weekday: "??" },
      { month: 12, day: null, weekday: null },
      { year: 2027 },
      { month: 2, day: 30, weekday: "화" },
    ];
    for (const raw of invalid) assert.deepEqual(resolveExtractedDate(raw, "2027-01-15"), { date: null });
  });
});

describe("draft-utils (중복 확인 범위와 저장 시각)", () => {
  const draft = { title: "방송", streamerId: "s1", date: "2026-12-20", startTime: "20:00", isAllDay: false };

  it("추출된 날짜의 최소~최대를 범위로 쓰고 잘못된 날짜는 뺀다", () => {
    const dates = ["2027-01-03", null, "2026-12-20", "2027-02-29", ""].map((date) => ({ date }));
    assert.deepEqual(getDraftDateRange(dates), { startKey: "2026-12-20", endKey: "2027-01-03" });
    assert.equal(getDraftDateRange([{ date: null }]), null);
  });

  it("같은 스트리머·날짜·시간일 때만 중복이다", () => {
    const existing = [{ streamer_id: "s1", start_time: "2026-12-20T11:00:00+00:00", is_all_day: false }];
    assert.equal(isDuplicateDraft(draft, existing), true);
    assert.equal(isDuplicateDraft({ ...draft, date: "2027-12-20" }, existing), false);
    assert.equal(isDuplicateDraft({ ...draft, startTime: "21:00" }, existing), false);
    assert.equal(isDuplicateDraft({ ...draft, streamerId: "s2" }, existing), false);
    assert.equal(isDuplicateDraft({ ...draft, isAllDay: true, startTime: null }, existing), false);
  });

  it("KST 1/1 종일 일정(UTC로는 12/31)을 1/1 중복으로 본다", () => {
    const existing = [{ streamer_id: "s1", start_time: "2026-12-31T15:00:00+00:00", is_all_day: true }];
    assert.equal(isDuplicateDraft({ ...draft, date: "2027-01-01", isAllDay: true, startTime: null }, existing), true);
  });

  it("잘못된 날짜·시간은 예외 대신 null을 반환한다", () => {
    assert.ok(toStartTimeIso(draft));
    for (const bad of [{ date: "2027-02-29" }, { date: "2027-2-3" }, { date: "" }, { startTime: "25:00" }]) {
      assert.equal(toStartTimeIso({ ...draft, ...bad }), null);
    }
  });
});
