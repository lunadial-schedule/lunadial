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

const { getKstDateKey, inferScheduleKstYear } = await import("../kst-date.ts");
const { resolveExtractedDate } = await import("../extracted-date.ts");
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

describe("resolveExtractedDate (AI가 읽은 날짜 처리)", () => {
  it("연도가 없으면 추정하고 확인 대상으로 표시한다", () => {
    const expected = { date: "2026-12-20", dateNote: "year_inferred" };
    assert.deepEqual(resolveExtractedDate({ year: null, month: 12, day: 20 }, "2027-01-15"), expected);
    assert.deepEqual(resolveExtractedDate({ month: "12", day: "20" }, "2027-01-15"), expected);
  });

  it("이미지에 적힌 연도는 바꾸지 않고, 멀면 확인 대상으로 표시한다", () => {
    assert.deepEqual(resolveExtractedDate({ year: 2026, month: 12, day: 20 }, "2027-01-15"), { date: "2026-12-20" });
    for (const year of [2023, 2025, 2027]) {
      assert.deepEqual(resolveExtractedDate({ year, month: 12, day: 20 }, "2027-01-15"), {
        date: `${year}-12-20`,
        dateNote: "year_far",
      });
    }
  });

  it("한 해의 중간에도 같은 규칙으로 적힌 연도를 판단한다", () => {
    assert.deepEqual(resolveExtractedDate({ year: 2026, month: 12, day: 20 }, "2026-06-15"), { date: "2026-12-20" });
    assert.deepEqual(resolveExtractedDate({ year: 2025, month: 12, day: 20 }, "2026-06-15"), {
      date: "2025-12-20",
      dateNote: "year_far",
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
      {},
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
