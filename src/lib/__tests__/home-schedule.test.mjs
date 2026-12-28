import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterNotStarted, followTodayKey } from "../home-schedule.ts";
import { addKstDays, getKstDateKey, parseDateInputMs } from "../kst-date.ts";

const BEFORE = "2026-12-31T23:59:00+09:00";
const AFTER = "2027-01-01T00:01:00+09:00";

describe("home-schedule (자정 이후 홈 표시)", () => {
  it("12/31 23:59에 만든 페이지를 1/1 00:01에 열면 1/1로 이동한다", () => {
    const rendered = getKstDateKey(BEFORE);
    assert.equal(followTodayKey(rendered, rendered, getKstDateKey(AFTER)), "2027-01-01");
  });

  it("사용자가 다른 날짜로 옮겨 둔 경우에는 자정이 지나도 그대로 둔다", () => {
    const today = getKstDateKey(BEFORE);
    for (const moved of [addKstDays(today, -1), addKstDays(today, 1), "2026-12-20"]) {
      assert.equal(followTodayKey(moved, today, getKstDateKey(AFTER)), moved);
    }
  });

  it("같은 날 안에서는 날짜가 바뀌지 않는다", () => {
    assert.equal(followTodayKey("2026-06-15", "2026-06-15", "2026-06-15"), "2026-06-15");
  });

  it("이미 시작한 일정은 빼고 연도를 넘어가는 다음 일정은 남긴다", () => {
    const events = [
      { id: "started", start_time: "2027-01-01T00:00:00+09:00" },
      { id: "now", start_time: AFTER },
      { id: "next", start_time: "2027-01-01T11:00:00+00:00" },
    ];
    assert.deepEqual(filterNotStarted(events, parseDateInputMs(BEFORE)).map((e) => e.id), ["started", "now", "next"]);
    assert.deepEqual(filterNotStarted(events, parseDateInputMs(AFTER)).map((e) => e.id), ["next"]);
  });
});
