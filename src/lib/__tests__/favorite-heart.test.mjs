import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  getFavoriteHeartLabel,
  getFavoriteHeartState,
  getScheduleStreamerId,
} from "../favorite-heart.ts";

describe("getScheduleStreamerId (일정의 스트리머 ID)", () => {
  it("streamer_id를 먼저 쓰고, 없으면 streamers.id를 쓴다", () => {
    assert.equal(getScheduleStreamerId({ streamer_id: "s1", streamers: { id: "s2" } }), "s1");
    assert.equal(getScheduleStreamerId({ streamer_id: null, streamers: { id: "s2" } }), "s2");
  });

  it("스트리머가 연결되지 않은 일정이면 null이다", () => {
    assert.equal(getScheduleStreamerId(null), null);
    assert.equal(getScheduleStreamerId(undefined), null);
    assert.equal(getScheduleStreamerId({ streamer_id: null, streamers: null }), null);
    assert.equal(getScheduleStreamerId({}), null);
  });

  it("빈 문자열이나 공백뿐인 ID는 없는 것으로 본다", () => {
    assert.equal(getScheduleStreamerId({ streamer_id: "", streamers: { id: "  " } }), null);
    assert.equal(getScheduleStreamerId({ streamer_id: "  ", streamers: { id: "s2" } }), "s2");
  });
});

describe("getFavoriteHeartState (하트 상태)", () => {
  it("스트리머가 없으면 로그인 상태와 관계없이 숨긴다", () => {
    for (const authStatus of ["checking", "signed-in", "signed-out"]) {
      assert.equal(getFavoriteHeartState({ streamerId: null, authStatus, isFavorited: true }), "hidden");
    }
  });

  it("로그인 확인 중이면 로그인 안내가 아니라 checking이다", () => {
    assert.equal(getFavoriteHeartState({ streamerId: "s1", authStatus: "checking", isFavorited: null }), "checking");
  });

  it("로그인하지 않았으면 signed-out이다", () => {
    assert.equal(getFavoriteHeartState({ streamerId: "s1", authStatus: "signed-out", isFavorited: null }), "signed-out");
  });

  it("로그인했지만 즐겨찾기 여부를 모르면 loading, 알면 ready다", () => {
    assert.equal(getFavoriteHeartState({ streamerId: "s1", authStatus: "signed-in", isFavorited: null }), "loading");
    assert.equal(getFavoriteHeartState({ streamerId: "s1", authStatus: "signed-in", isFavorited: false }), "ready");
    assert.equal(getFavoriteHeartState({ streamerId: "s1", authStatus: "signed-in", isFavorited: true }), "ready");
  });
});

describe("getFavoriteHeartLabel (하트 버튼 이름)", () => {
  it("누르면 일어날 일을 알린다", () => {
    assert.equal(getFavoriteHeartLabel("ready", true), "즐겨찾기 해제");
    assert.equal(getFavoriteHeartLabel("ready", false), "즐겨찾기 추가");
    assert.equal(getFavoriteHeartLabel("signed-out", false), "즐겨찾기 추가");
  });

  it("상태를 모르는 동안에는 확인 중임을 알린다", () => {
    assert.equal(getFavoriteHeartLabel("checking", false), "로그인 확인 중");
    assert.equal(getFavoriteHeartLabel("loading", false), "즐겨찾기 상태 확인 중");
  });
});
