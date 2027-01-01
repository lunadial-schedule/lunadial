import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addKstDays,
  addKstMonths,
  formatKstDate,
  formatKstDateTime,
  formatKstDotMonthDayWithWeekday,
  formatKstKoreanDateTime,
  formatKstMonthDayKorean,
  formatKstMonthDayTime,
  formatKstShortDate,
  formatKstShortDateWithWeekday,
  formatKstTime,
  formatKstWeekdayLong,
  formatKstYearMonth,
  formatKstYearMonthDayKorean,
  getKstDateKey,
  getKstDayBoundsIso,
  getKstMonthGrid,
  getKstMonthKey,
  getKstParts,
  isSameKstDay,
  parseDateInputMs,
  parseKstDateKey,
} from "../kst-date.ts";

describe("kst-date (런타임 TZ 독립 KST 변환 및 포맷)", () => {
  it("자정 경계(2026-12-19T15:11:00Z = 2026-12-20 00:11 KST)를 정확히 KST 당일로 계산한다", () => {
    const iso = "2026-12-19T15:11:00Z";

    assert.equal(getKstDateKey(iso), "2026-12-20");
    assert.equal(getKstMonthKey(iso), "2026-12");
    assert.equal(formatKstShortDateWithWeekday(iso), "12/20(일)");
    assert.equal(formatKstDotMonthDayWithWeekday(iso), "12.20 (일)");
    assert.equal(formatKstTime(iso), "00:11");
    assert.equal(formatKstWeekdayLong(iso), "일요일");
    assert.equal(isSameKstDay(iso, "2026-12-20"), true);
    assert.equal(isSameKstDay(iso, "2026-12-19"), false);
  });

  it("종일 일정(2026-11-28T15:00:00+00:00 = 2026-11-29 00:00 KST)을 KST 다음 날로 그룹핑한다", () => {
    const allDayIso = "2026-11-28T15:00:00+00:00";

    assert.equal(getKstDateKey(allDayIso), "2026-11-29");
    assert.equal(formatKstTime(allDayIso), "00:00");
    assert.equal(isSameKstDay(allDayIso, "2026-11-29"), true);
    assert.equal(isSameKstDay(allDayIso, "2026-11-28"), false);
  });

  it("/updates 및 /notices 타임스탬프를 UTC와 무관하게 KST(+9h)로 포맷한다", () => {
    assert.equal(
      formatKstDateTime("2026-12-15T08:43:08.455643+00:00"),
      "2026-12-15 17:43"
    );
    assert.equal(
      formatKstMonthDayTime("2026-12-20T05:00:00+00:00"),
      "12/20 14:00"
    );
    assert.equal(
      formatKstKoreanDateTime("2026-03-24T06:36:52.196+00:00"),
      "2026년 03월 24일 15:36"
    );
    assert.equal(formatKstDate("2026-03-24T06:36:52.196+00:00"), "2026-03-24");
    assert.equal(formatKstShortDate("2026-03-24T06:36:52.196+00:00"), "3/24");
  });

  it("일간 제목은 연도를 포함해 같은 월·일의 다른 해를 구분한다", () => {
    assert.equal(formatKstYearMonthDayKorean("2026-01-01"), "2026년 1월 1일");
    assert.equal(formatKstYearMonthDayKorean("2027-01-01"), "2027년 1월 1일");
    assert.notEqual(
      formatKstYearMonthDayKorean("2026-01-01"),
      formatKstYearMonthDayKorean("2027-01-01")
    );
    assert.equal(formatKstYearMonthDayKorean("2027-12-31"), "2027년 12월 31일");
  });

  it("업데이트 로그 시작 시각은 기록 시각과 같은 연도 포함 형식(yyyy-MM-dd HH:mm)으로 KST 기준 표시한다", () => {
    // 2027-01-03 22:00 KST
    assert.equal(formatKstDateTime("2027-01-03T13:00:00Z"), "2027-01-03 22:00");
    // 연말 경계: UTC로는 2026년이지만 KST로는 2027-01-01 00:30
    assert.equal(formatKstDateTime("2026-12-31T15:30:00Z"), "2027-01-01 00:30");
    assert.equal(formatKstDateTime("2026-12-30T01:02:00Z"), "2026-12-30 10:02");
  });

  it("월말/연말 자정 경계(2026-12-31T15:30:00Z = 2027-01-01 00:30 KST)와 월간 달력 그리드를 정확히 계산한다", () => {
    const yearBoundaryIso = "2026-12-31T15:30:00Z";

    assert.equal(getKstDateKey(yearBoundaryIso), "2027-01-01");
    assert.equal(getKstMonthKey(yearBoundaryIso), "2027-01");
    assert.equal(formatKstYearMonth(yearBoundaryIso), "2027년 1월");
    assert.equal(formatKstMonthDayKorean(yearBoundaryIso), "1월 1일");
    assert.equal(formatKstYearMonthDayKorean(yearBoundaryIso), "2027년 1월 1일");
    // 연말 UTC 시각(2026-12-31 14:59:59Z)은 아직 KST 2026-12-31 23:59
    assert.equal(formatKstYearMonthDayKorean("2026-12-31T14:59:59Z"), "2026년 12월 31일");
    assert.equal(formatKstDotMonthDayWithWeekday(yearBoundaryIso), "01.01 (금)");

    // 2026년 12월: 12/1 화요일(startPadding=2) + 31일 = 33 <= 35 -> 5주(35칸)
    const decGrid = getKstMonthGrid("2026-12");
    assert.equal(decGrid.length, 35);
    assert.equal(decGrid[0].dateKey, "2026-11-29");
    assert.equal(decGrid[0].isCurrentMonth, false);
    assert.equal(decGrid[2].dateKey, "2026-12-01");
    assert.equal(decGrid[2].weekday, 2);
    assert.equal(decGrid[2].isCurrentMonth, true);
    assert.equal(decGrid[34].dateKey, "2027-01-02");

    // 2027년 1월: 1/1 금요일(startPadding=5) + 31일 = 36 > 35 -> 6주(42칸)
    const janGrid = getKstMonthGrid("2027-01");
    assert.equal(janGrid.length, 42);
    assert.equal(janGrid[0].dateKey, "2026-12-27");
    assert.equal(janGrid[5].dateKey, "2027-01-01");
    assert.equal(janGrid[5].weekday, 5);
    assert.equal(janGrid[41].dateKey, "2027-02-06");
  });

  it("KST 일·월 덧셈(윤년 및 월말 보정 포함)이 정확하다", () => {
    assert.equal(addKstDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addKstDays("2026-03-01", -1), "2026-02-28");
    assert.equal(addKstDays("2024-03-01", -1), "2024-02-29");

    assert.equal(addKstMonths("2026-01-31", 1), "2026-02-28");
    assert.equal(addKstMonths("2024-01-31", 1), "2024-02-29");
    assert.equal(addKstMonths("2026-01-15", -1), "2025-12-15");
    assert.equal(addKstMonths("2026-12-20", 1), "2027-01-20");
  });

  it("getKstDayBoundsIso가 KST 하루(00:00:00.000 ~ 23:59:59.999)의 정확한 UTC ISO 경계를 반환한다", () => {
    const expected = {
      startIso: "2026-12-19T15:00:00.000Z",
      endIso: "2026-12-20T14:59:59.999Z",
    };

    assert.deepEqual(getKstDayBoundsIso("2026-12-20"), expected);
    assert.deepEqual(getKstDayBoundsIso("2026-12-19T15:11:00Z"), expected);
    assert.deepEqual(getKstDayBoundsIso("2026-12-20T14:59:59.999Z"), expected);
  });

  it("잘못되거나 빈 날짜 입력을 예외 없이 안전하게 방어한다", () => {
    const invalidInputs = [
      "",
      "   ",
      "invalid-date",
      "2026-02-30",
      "2026-13-01",
      null,
      undefined,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      new Date("invalid"),
    ];

    for (const bad of invalidInputs) {
      assert.equal(parseDateInputMs(bad), null);
      assert.equal(getKstParts(bad), null);
      assert.equal(getKstDateKey(bad), "");
      assert.equal(getKstMonthKey(bad), "");
      assert.equal(formatKstDateTime(bad), "");
      assert.equal(formatKstMonthDayTime(bad), "");
      assert.equal(formatKstTime(bad), "");
      assert.equal(formatKstKoreanDateTime(bad), "");
      assert.equal(formatKstYearMonthDayKorean(bad), "");
      assert.equal(getKstDayBoundsIso(bad), null);
      assert.deepEqual(getKstMonthGrid(bad), []);
      assert.equal(isSameKstDay(bad, "2026-12-20"), false);
    }

    assert.equal(parseKstDateKey("2026-02-30"), null);
    assert.equal(parseKstDateKey("2026-12-20")?.day, 20);
    assert.equal(addKstDays("invalid", 1), "");
    assert.equal(addKstMonths("2026-12-20", Number.NaN), "");
  });
});
