// 초안 승인 규칙(공고 2.5절 3번). 손으로 넣은 것과 AI가 만든 것 모두에 적용한다.
export const SUPERLATIVES = ["가장", "최초", "최고", "제일", "최대", "최소"];

export type Draft = {
  body: string;
  choices: string[];
  criterion: string;
  evidence: string;
  evidence_source: string;
};

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** 승인할 수 없는 까닭 목록. 비어 있으면 승인 가능 */
export function approvalProblems(d: Draft, sourceText: string): string[] {
  const problems: string[] = [];
  const text = [d.body, ...d.choices].join(" ");
  const sup = SUPERLATIVES.filter((w) => text.includes(w));
  if (sup.length > 0 && norm(d.criterion) === "") {
    problems.push(`최상급 표현(${sup.join(", ")})이 있어 판단 기준이 필요함`);
  }
  const ev = norm(d.evidence);
  if (ev === "") problems.push("근거 문장이 없음");
  else if (ev.replace(/[\s\p{P}]/gu, "").length < 5) problems.push("근거 문장이 너무 짧음(자료의 문장을 그대로 따와야 함)");
  else if (norm(sourceText) === "") problems.push("대회의 자료가 저장되지 않음");
  else if (!norm(sourceText).includes(ev)) problems.push("근거 문장이 대회의 자료에 그대로 있지 않음");
  if (norm(d.evidence_source) === "") problems.push("근거의 출처가 없음");
  const cs = d.choices.map((c) => norm(c).toLowerCase());
  if (cs.length !== 4 || cs.some((c) => c === "")) problems.push("선택지 4개를 모두 채워야 함");
  else if (new Set(cs).size !== 4) problems.push("선택지 4개가 서로 달라야 함");
  return problems;
}
