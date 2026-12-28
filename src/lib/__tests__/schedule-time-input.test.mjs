import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getTimeFromInput, toggleAllDayInput } from "../schedule-time-input.ts";

describe("schedule-time-input (하루 종일 전환)", () => {
  it("1월에 지난 12월 일정을 전환해도 날짜와 원래 시간이 유지된다", () => {
    const original = "2026-12-20T20:00";
    const time = getTimeFromInput(original);
    const allDay = toggleAllDayInput(original, true, time);

    assert.equal(allDay, "2026-12-20");
    assert.equal(toggleAllDayInput(allDay, false, time), original);
  });

  it("연말·연초와 같은 해 날짜를 바꾸지 않는다", () => {
    for (const date of ["2026-12-31", "2027-01-01", "2026-06-15"]) {
      assert.equal(toggleAllDayInput(`${date}T23:59`, true, "09:00"), date);
      assert.equal(toggleAllDayInput(date, false, "00:01"), `${date}T00:01`);
    }
  });

  it("종일 상태에서 날짜를 바꾼 뒤 해제하면 바꾼 날짜에 시간을 붙인다", () => {
    assert.equal(toggleAllDayInput("2026-12-25", false, "20:00"), "2026-12-25T20:00");
  });

  it("날짜가 비어 있으면 빈 값을 유지한다", () => {
    assert.equal(toggleAllDayInput("", true, "20:00"), "");
    assert.equal(toggleAllDayInput("", false, "20:00"), "");
  });

  it("시간이 없는 입력값은 null을 반환한다", () => {
    assert.equal(getTimeFromInput("2026-12-20"), null);
    assert.equal(getTimeFromInput(""), null);
  });
});
