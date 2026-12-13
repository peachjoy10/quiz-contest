import "server-only";

// AI 문항 초안(공고 2.5절). 서버에서만 OpenRouter를 부른다. 키는 브라우저로 내려가지 않는다.
export const AI_MODELS = [
  "meta/muse-ember-1.1:free",
  "google/gemma-4-31b-it:free",
  "nvidia/nemotron-3.5-super-vl:free",
];
const PER_MODEL_MS = 18_000;
const TOTAL_MS = 50_000;

export type AiDraft = {
  body: string;
  choices: string[];
  correct_choice: number;
  criterion: string;
  evidence: string;
  evidence_source: string;
};

const PROMPT = `너는 퀴즈 출제 도우미다. 아래 [자료]만 근거로 4지선다 문항 5개를 만든다.
규칙:
- evidence는 [자료]에서 한 문장을 글자 하나 바꾸지 말고 그대로 복사한다.
- 「가장」「최초」「최고」「제일」「최대」「최소」가 들어가면 criterion에 무엇으로 잰 것인지, 언제 기준인지 적는다. 없으면 빈 문자열.
- evidence_source에는 자료를 어디서 가져왔는지 적는다(자료에 출처가 없으면 "출제자 제공 자료").
- 선택지 4개는 서로 달라야 한다. correct_choice는 정답 선택지 번호 1~4.
- 실제 사람의 이름은 쓰지 않는다.
JSON만 출력한다: {"questions":[{"body":"","choices":["","","",""],"correct_choice":1,"criterion":"","evidence":"","evidence_source":""}]}`;

/** 응답 글에서 JSON 객체를 찾아 읽는다(앞뒤 설명·코드 울타리 허용) */
export function parseDrafts(text: string): AiDraft[] {
  const fenced = text.replace(/```(?:json)?/gi, "");
  for (let start = fenced.indexOf("{"); start !== -1; start = fenced.indexOf("{", start + 1)) {
    let depth = 0;
    let inStr = false;
    for (let i = start; i < fenced.length; i++) {
      const ch = fenced[i];
      if (inStr) {
        if (ch === "\\") i++;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) {
        try {
          const obj = JSON.parse(fenced.slice(start, i + 1));
          const list = Array.isArray(obj?.questions) ? obj.questions : null;
          if (list) return list.map(clean).filter((d: AiDraft | null): d is AiDraft => d !== null);
        } catch {
          /* 다음 { 부터 다시 */
        }
        break;
      }
    }
  }
  return [];
}

function clean(x: unknown): AiDraft | null {
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const choices = Array.isArray(o.choices) ? o.choices.map((c) => str(c, 200)) : [];
  const correct = Number(o.correct_choice);
  const d: AiDraft = {
    body: str(o.body, 1000),
    choices,
    correct_choice: correct,
    criterion: str(o.criterion, 500),
    evidence: str(o.evidence, 2000),
    evidence_source: str(o.evidence_source, 500),
  };
  if (!d.body || choices.length !== 4 || choices.some((c) => !c)) return null;
  if (!Number.isInteger(correct) || correct < 1 || correct > 4) return null;
  return d;
}

export async function generateDrafts(
  source: string,
): Promise<{ ok: true; model: string; drafts: AiDraft[] } | { ok: false; reason: string }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { ok: false, reason: "AI 키가 설정되지 않음" };
  const deadline = Date.now() + TOTAL_MS;
  const reasons: string[] = [];
  for (const model of AI_MODELS) {
    const left = deadline - Date.now();
    if (left < 3_000) break;
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: PROMPT },
            { role: "user", content: `[자료]\n${source.slice(0, 12000)}` },
          ],
          temperature: 0.3,
        }),
        signal: AbortSignal.timeout(Math.min(PER_MODEL_MS, left)),
      });
      if (!res.ok) {
        reasons.push(`${model}: HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      const drafts = typeof text === "string" ? parseDrafts(text) : [];
      if (drafts.length > 0) return { ok: true, model, drafts: drafts.slice(0, 10) };
      reasons.push(`${model}: 형식이 맞지 않는 응답`);
    } catch (e) {
      reasons.push(`${model}: ${e instanceof Error && e.name === "TimeoutError" ? "시간 초과" : "호출 오류"}`);
    }
  }
  return { ok: false, reason: reasons.join(" / ") || "시간 초과" };
}
