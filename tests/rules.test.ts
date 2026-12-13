// 실행: node --test tests/   (Node 24의 타입 제거 기능으로 .ts를 바로 실행)
import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalProblems } from "../lib/rules.ts";
import { parseKst, toLocalInput } from "../lib/time.ts";

const SRC = "서울은 대한민국의 수도이다. 한라산은 남한에서 가장 높은 산이며 높이는 1947미터이다.";
const ok = {
  body: "대한민국의 수도는?",
  choices: ["서울", "부산", "대구", "인천"],
  criterion: "",
  evidence: "서울은 대한민국의 수도이다.",
  evidence_source: "출제자 자료",
};

test("규칙을 모두 지킨 초안은 승인 가능", () => {
  assert.deepEqual(approvalProblems(ok, SRC), []);
});

test("최상급 표현이 있는데 판단 기준이 없으면 막힘", () => {
  const d = { ...ok, body: "남한에서 가장 높은 산은?", evidence: "한라산은 남한에서 가장 높은 산이며 높이는 1947미터이다." };
  assert.equal(approvalProblems(d, SRC).length, 1);
  assert.deepEqual(approvalProblems({ ...d, criterion: "해발 높이, 2026년 기준" }, SRC), []);
});

test("최상급 표현이 선택지에만 있어도 판단 기준 필요", () => {
  const d = { ...ok, choices: ["서울", "가장 큰 도시", "대구", "인천"] };
  assert.equal(approvalProblems(d, SRC).length, 1);
});

test("근거 문장이 자료에 없거나 비면 막힘", () => {
  assert.equal(approvalProblems({ ...ok, evidence: "서울은 큰 도시이다." }, SRC).length, 1);
  assert.equal(approvalProblems({ ...ok, evidence: "  " }, SRC).length, 1);
  assert.equal(approvalProblems(ok, "").length, 1);
});

test("근거의 출처가 없으면 막힘", () => {
  assert.equal(approvalProblems({ ...ok, evidence_source: "" }, SRC).length, 1);
});

test("선택지가 겹치면 막힘(공백·대소문자 무시)", () => {
  assert.equal(approvalProblems({ ...ok, choices: ["서울", "서울 ", "대구", "인천"] }, SRC).length, 1);
  assert.equal(approvalProblems({ ...ok, choices: ["A", "a", "b", "c"] }, SRC).length, 1);
});

test("시각 칸은 한국 시각으로 읽음", () => {
  assert.equal(parseKst("2026-12-15T09:00")?.toISOString(), "2026-12-15T00:00:00.000Z");
  assert.equal(parseKst("2026-12-15T09:00:00+09:00")?.toISOString(), "2026-12-15T00:00:00.000Z");
  assert.equal(parseKst("내일 9시"), null);
  assert.equal(parseKst(undefined), null);
  assert.equal(toLocalInput(new Date("2026-12-15T00:00:00Z")), "2026-12-15T09:00");
});

// 리뷰어 지적 B5·B6(2026-12-13) — 먼저 실패하는지 확인한 뒤 고침
test("없는 날짜·시각은 받지 않음", () => {
  assert.equal(parseKst("2026-02-31T09:00"), null);
  assert.equal(parseKst("2026-12-15T24:00"), null);
  assert.equal(parseKst("2026-13-01T09:00"), null);
  assert.equal(parseKst("2026-02-30T09:00:00+09:00"), null);
});

test("근거 문장이 너무 짧으면(한두 글자) 막힘", () => {
  assert.equal(approvalProblems({ ...ok, evidence: "." }, SRC).length, 1);
  assert.equal(approvalProblems({ ...ok, evidence: "의" }, SRC).length, 1);
});
