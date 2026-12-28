import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getAuthViewStatus, getUserDisplayName } from "../auth-view.ts";

describe("getAuthViewStatus (로그인 상태 표시)", () => {
  it("세션 확인 중이고 사용자를 모르면 checking이다", () => {
    assert.equal(getAuthViewStatus({ hasUser: false, isSessionLoading: true }), "checking");
  });

  it("세션이 없다고 확정되면 signed-out이다", () => {
    assert.equal(getAuthViewStatus({ hasUser: false, isSessionLoading: false }), "signed-out");
  });

  it("사용자를 알면 확인이 끝나기 전에도 signed-in이다", () => {
    assert.equal(getAuthViewStatus({ hasUser: true, isSessionLoading: true }), "signed-in");
    assert.equal(getAuthViewStatus({ hasUser: true, isSessionLoading: false }), "signed-in");
  });
});

describe("getUserDisplayName (표시 이름)", () => {
  const email = "luna@example.com";

  it("닉네임, 계정 이름, 이메일 앞부분 순서로 고른다", () => {
    assert.equal(getUserDisplayName({ nickname: "루나", metadataName: "Luna", email }), "루나");
    assert.equal(getUserDisplayName({ nickname: null, metadataName: "Luna", email }), "Luna");
    assert.equal(getUserDisplayName({ email }), "luna");
  });

  it("빈 문자열, 공백, 문자열이 아닌 값은 건너뛴다", () => {
    assert.equal(getUserDisplayName({ nickname: "", metadataName: "  ", email }), "luna");
    assert.equal(getUserDisplayName({ metadataName: { first: "Luna" }, email }), "luna");
  });

  it("쓸 수 있는 값이 없으면 기본 표시를 쓴다", () => {
    assert.equal(getUserDisplayName({}), "사용자");
    assert.equal(getUserDisplayName({ nickname: null, email: "" }), "사용자");
  });
});
