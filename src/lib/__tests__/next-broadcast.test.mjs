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

const { formatNextBroadcast, isNextBroadcastCandidate, NO_NEXT_BROADCAST_LABEL, pickNextBroadcasts } =
  await import("../next-broadcast.ts");

const ms = (iso) => Date.parse(iso);

// 종일 일정은 한국 브라우저에서 new Date("YYYY-MM-DDT00:00:00").toISOString()으로 저장되어 KST 00:00이 된다
const allDay = (id, dateKey, streamerId = "s1") => ({
  id,
  streamer_id: streamerId,
  start_time: new Date(ms(`${dateKey}T00:00:00+09:00`)).toISOString(),
  is_all_day: true,
});
const timed = (id, kstDateTime, streamerId = "s1") => ({
  id,
  streamer_id: streamerId,
  start_time: new Date(ms(`${kstDateTime}+09:00`)).toISOString(),
  is_all_day: false,
});

const JAN_01_1240 = ms("2027-01-01T12:40:00+09:00");
const DEC_31_2359 = ms("2026-12-31T23:59:00+09:00");
const JAN_01_0001 = ms("2027-01-01T00:01:00+09:00");
const JAN_01_2359 = ms("2027-01-01T23:59:59.999+09:00");
const JAN_02_0000 = ms("2027-01-02T00:00:00+09:00");

describe("isNextBroadcastCandidate (다음 방송 대상)", () => {
  it("오늘 종일 일정은 시작 시각(00:00)이 지나도 대상이다", () => {
    assert.equal(isNextBroadcastCandidate(allDay("a", "2027-01-01"), JAN_01_1240), true);
  });

  it("종일 일정은 그날 KST 23:59:59까지 대상이고 다음 날 00:00부터 빠진다", () => {
    const today = allDay("a", "2027-01-01");
    assert.equal(isNextBroadcastCandidate(today, JAN_01_2359), true);
    assert.equal(isNextBroadcastCandidate(today, JAN_02_0000), false);
  });

  it("자정 직전(12/31 23:59)에는 12/31 종일과 1/1 종일이 모두 대상이다", () => {
    assert.equal(isNextBroadcastCandidate(allDay("a", "2026-12-31"), DEC_31_2359), true);
    assert.equal(isNextBroadcastCandidate(allDay("b", "2027-01-01"), DEC_31_2359), true);
  });

  it("자정 직후(1/1 00:01)에는 어제(12/31) 종일은 빠지고 오늘 종일은 남는다", () => {
    assert.equal(isNextBroadcastCandidate(allDay("a", "2026-12-31"), JAN_01_0001), false);
    assert.equal(isNextBroadcastCandidate(allDay("b", "2027-01-01"), JAN_01_0001), true);
  });

  it("시간 일정은 아직 시작하지 않은 것만 대상이다", () => {
    assert.equal(isNextBroadcastCandidate(timed("a", "2027-01-01T12:00:00"), JAN_01_1240), false);
    assert.equal(isNextBroadcastCandidate(timed("b", "2027-01-01T12:40:00"), JAN_01_1240), true);
    assert.equal(isNextBroadcastCandidate(timed("c", "2027-01-01T20:00:00"), JAN_01_1240), true);
  });

  it("잘못된 시작 시각은 대상이 아니다", () => {
    assert.equal(isNextBroadcastCandidate({ start_time: "not-a-date", is_all_day: true }, JAN_01_1240), false);
    assert.equal(isNextBroadcastCandidate({ start_time: "", is_all_day: false }, JAN_01_1240), false);
  });
});

describe("pickNextBroadcasts (스트리머별 다음 방송 고르기)", () => {
  it("QA 재현: 오늘 종일 일정이 있으면 1/3 08:00이나 내일 종일 대신 오늘 종일을 고른다", () => {
    const picked = pickNextBroadcasts(
      [
        timed("yato-next", "2027-01-03T08:00:00", "yato"),
        allDay("yato-today", "2027-01-01", "yato"),
        allDay("odan-tomorrow", "2027-01-02", "odan"),
        allDay("odan-today", "2027-01-01", "odan"),
      ],
      JAN_01_1240
    );
    assert.equal(picked.get("yato")?.id, "yato-today");
    assert.equal(picked.get("odan")?.id, "odan-today");
  });

  it("오늘 종일과 오늘 이후 시간 일정이 함께 있으면 오늘 종일을 고른다(시작 시각이 더 이르다)", () => {
    const picked = pickNextBroadcasts(
      [timed("later", "2027-01-01T20:00:00"), allDay("today", "2027-01-01")],
      JAN_01_1240
    );
    assert.equal(picked.get("s1")?.id, "today");
  });

  it("어제 종일은 제외하고 다음 일정을 고른다", () => {
    const picked = pickNextBroadcasts(
      [allDay("yesterday", "2026-12-31"), timed("next", "2027-01-01T20:00:00")],
      JAN_01_0001
    );
    assert.equal(picked.get("s1")?.id, "next");
  });

  it("대상이 없으면 그 스트리머는 결과에 없다(빈 상태)", () => {
    const picked = pickNextBroadcasts(
      [allDay("yesterday", "2026-12-31"), timed("started", "2027-01-01T00:00:00")],
      JAN_01_0001
    );
    assert.equal(picked.has("s1"), false);
    assert.equal(pickNextBroadcasts([], JAN_01_0001).size, 0);
  });

  it("스트리머 ID가 없는 일정은 건너뛴다", () => {
    const picked = pickNextBroadcasts([{ ...allDay("a", "2027-01-01"), streamer_id: null }], JAN_01_1240);
    assert.equal(picked.size, 0);
  });

  it("같은 일정이 뷰와 추가 조회에서 두 번 와도, 순서가 바뀌어도 같은 결과를 낸다", () => {
    const a = allDay("a", "2027-01-02");
    const b = allDay("b", "2027-01-02");
    const forward = pickNextBroadcasts([a, b, a], JAN_01_1240);
    const backward = pickNextBroadcasts([b, a, b], JAN_01_1240);
    assert.equal(forward.get("s1")?.id, "a");
    assert.equal(backward.get("s1")?.id, "a");
  });
});

describe("formatNextBroadcast (다음 방송 문구)", () => {
  it("오늘 종일 일정은 '오늘 종일'로 보인다", () => {
    assert.equal(formatNextBroadcast(allDay("a", "2027-01-01"), JAN_01_1240), "오늘 종일");
    assert.equal(formatNextBroadcast(allDay("a", "2027-01-01"), JAN_01_0001), "오늘 종일");
  });

  it("자정 직전에는 다음 날 종일이 '내일 종일', 자정 직후에는 '오늘 종일'이다", () => {
    const jan1 = allDay("a", "2027-01-01");
    assert.equal(formatNextBroadcast(jan1, DEC_31_2359), "내일 종일");
    assert.equal(formatNextBroadcast(jan1, JAN_01_0001), "오늘 종일");
  });

  it("페이지를 연 채 자정이 지나 어제 종일 일정이 남아 있으면 '예정 없음'으로 보인다", () => {
    assert.equal(formatNextBroadcast(allDay("a", "2026-12-31"), JAN_01_0001), NO_NEXT_BROADCAST_LABEL);
  });

  it("시간 일정 문구는 그대로다", () => {
    assert.equal(formatNextBroadcast(timed("a", "2027-01-03T08:00:00"), JAN_01_1240), "1/3 08:00");
    assert.equal(formatNextBroadcast(timed("a", "2027-01-02T08:00:00"), JAN_01_1240), "내일 08:00");
    assert.equal(formatNextBroadcast(timed("a", "2027-01-01T15:00:00"), JAN_01_1240), "오늘 15:00 · 2시간 후");
    assert.equal(formatNextBroadcast(null, JAN_01_1240), NO_NEXT_BROADCAST_LABEL);
  });

  it("다음 방송 빠른 순 정렬에서 오늘 종일(오늘 00:00)은 오늘 시간 일정보다 앞, 내일 일정보다 앞에 놓인다", () => {
    const rows = [
      timed("tomorrow", "2027-01-02T08:00:00"),
      timed("today-evening", "2027-01-01T20:00:00"),
      allDay("today-all-day", "2027-01-01"),
    ];
    const sorted = [...rows].sort((x, y) => ms(x.start_time) - ms(y.start_time)).map((r) => r.id);
    assert.deepEqual(sorted, ["today-all-day", "today-evening", "tomorrow"]);
  });
});
