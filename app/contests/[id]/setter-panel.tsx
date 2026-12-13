"use client";

import { useState } from "react";
import {
  aiDraft,
  approveQuestion,
  deleteQuestion,
  saveQuestion,
  saveSource,
  unapproveQuestion,
  updateContest,
} from "@/app/actions";
import { ActionForm } from "@/components/result";

export type SetterQuestion = {
  id: string;
  body: string;
  choices: string[];
  correct_choice: number;
  approved: boolean;
  criterion: string;
  evidence: string;
  evidence_source: string;
  origin: "manual" | "ai";
};

const input = "mt-1 block w-full rounded border px-2 py-1";

export function SetterPanel(props: {
  contestId: number;
  started: boolean;
  title: string;
  startsLocal: string;
  endsLocal: string;
  sourceText: string;
  questions: SetterQuestion[];
}) {
  const { contestId, started, questions } = props;
  const drafts = questions.filter((q) => !q.approved);
  const approved = questions.filter((q) => q.approved);
  const hidden = <input type="hidden" name="contest_id" value={contestId} />;

  return (
    <div className="space-y-6">
      {started && (
        <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
          대회가 시작되어 문항, 정답, 시각을 고칠 수 없습니다(누르면 「막힘」).
        </p>
      )}

      <details className="rounded-lg border bg-white p-4">
        <summary className="cursor-pointer font-semibold">대회 정보 고치기(시작 전만)</summary>
        <ActionForm action={updateContest} className="mt-3 grid gap-2 sm:grid-cols-3">
          {hidden}
          <label className="sm:col-span-3">
            대회 이름
            <input name="title" defaultValue={props.title} required className={input} />
          </label>
          <label>
            시작 시각(한국)
            <input name="starts_at" type="datetime-local" defaultValue={props.startsLocal} required className={input} />
          </label>
          <label>
            종료 시각(한국)
            <input name="ends_at" type="datetime-local" defaultValue={props.endsLocal} required className={input} />
          </label>
          <button className="self-end rounded border px-3 py-1">대회 정보 저장</button>
        </ActionForm>
      </details>

      <section className="space-y-2 rounded-lg border bg-white p-4">
        <h2 className="font-semibold">대회의 자료</h2>
        <p className="text-sm text-slate-600">
          문항의 근거 문장은 이 자료에서 그대로 따와야 합니다. 「AI 초안」은 이 칸의 글로 문항 초안을 만듭니다.
        </p>
        <SourceForms contestId={contestId} initial={props.sourceText} />
      </section>

      <section className="space-y-2 rounded-lg border bg-white p-4">
        <h2 className="font-semibold">문항 넣기(손으로)</h2>
        <p className="text-sm text-slate-600">
          저장하면 초안이 됩니다. 승인하려면: 최상급 표현(가장·최초·최고·제일·최대·최소)이 있으면 판단 기준, 자료에 그대로 있는 근거 문장,
          근거의 출처, 서로 다른 선택지 4개가 필요합니다.
        </p>
        <ActionForm action={saveQuestion} resetOnSuccess className="space-y-2">
          {hidden}
          <QuestionFields testids />
          <button data-testid="question-save" className="rounded bg-blue-600 px-3 py-2 text-white">
            문항 저장(초안)
          </button>
        </ActionForm>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">초안 ({drafts.length}개)</h2>
        {drafts.length === 0 && <p className="text-sm text-slate-500">초안이 없습니다.</p>}
        {drafts.map((q) => (
          <QuestionCard key={q.id} q={q} contestId={contestId} />
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">승인한 문항 ({approved.length}개, 응시하려면 5~20개)</h2>
        {approved.map((q) => (
          <QuestionCard key={q.id} q={q} contestId={contestId} />
        ))}
      </section>
    </div>
  );
}

function SourceForms({ contestId, initial }: { contestId: number; initial: string }) {
  const [text, setText] = useState(initial);
  return (
    <div className="space-y-2">
      <textarea
        data-testid="source-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        className={input}
        placeholder="자료를 붙여 넣으세요"
      />
      <div className="flex flex-wrap gap-2">
        <ActionForm action={saveSource}>
          <input type="hidden" name="contest_id" value={contestId} />
          <input type="hidden" name="source_text" value={text} />
          <button data-testid="source-save" className="rounded border px-3 py-1">
            자료 저장
          </button>
        </ActionForm>
        <ActionForm action={aiDraft}>
          <input type="hidden" name="contest_id" value={contestId} />
          <input type="hidden" name="source_text" value={text} />
          <button data-testid="ai-draft" className="rounded border border-purple-400 px-3 py-1 text-purple-800">
            AI 초안 만들기(최대 1분)
          </button>
        </ActionForm>
      </div>
    </div>
  );
}

function QuestionFields({ testids, q }: { testids?: boolean; q?: SetterQuestion }) {
  const t = (id: string) => (testids ? { "data-testid": id } : {});
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="sm:col-span-2">
        본문
        <textarea {...t("question-body")} name="body" defaultValue={q?.body} required rows={2} className={input} />
      </label>
      {[1, 2, 3, 4].map((i) => (
        <label key={i}>
          선택지 {i}
          <input {...t(`question-choice-${i}`)} name={`choice_${i}`} defaultValue={q?.choices[i - 1]} required className={input} />
        </label>
      ))}
      <label>
        정답 번호(1~4)
        <select {...t("question-correct")} name="correct_choice" defaultValue={q?.correct_choice ?? 1} className={input}>
          {[1, 2, 3, 4].map((i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>
      </label>
      <label>
        판단 기준(최상급 표현이 있으면 필수)
        <input {...t("question-criterion")} name="criterion" defaultValue={q?.criterion} className={input} />
      </label>
      <label className="sm:col-span-2">
        근거 문장(자료에서 그대로)
        <textarea {...t("question-evidence")} name="evidence" defaultValue={q?.evidence} rows={2} className={input} />
      </label>
      <label className="sm:col-span-2">
        근거의 출처
        <input {...t("question-evidence-source")} name="evidence_source" defaultValue={q?.evidence_source} className={input} />
      </label>
    </div>
  );
}

// 초안 카드 1개 = 본문 글 + 그 초안의 승인 단추(공고 2.6.10 보완)
function QuestionCard({ q, contestId }: { q: SetterQuestion; contestId: number }) {
  const idField = <input type="hidden" name="question_id" value={q.id} />;
  return (
    <article className="space-y-1 rounded-lg border bg-white p-3 text-sm">
      <p className="font-medium">
        <span className="mr-2 rounded bg-slate-100 px-1 text-xs">{q.approved ? "승인됨" : "초안"}{q.origin === "ai" ? "·AI" : ""}</span>
        {q.body}
      </p>
      <ol className="list-decimal pl-6">
        {q.choices.map((c, i) => (
          <li key={i} className={i + 1 === q.correct_choice ? "font-semibold text-green-800" : ""}>
            {c}
            {i + 1 === q.correct_choice && " (정답)"}
          </li>
        ))}
      </ol>
      <p className="text-slate-600">판단 기준: {q.criterion || "(없음)"}</p>
      <p className="text-slate-600">근거 문장: {q.evidence || "(없음)"}</p>
      <p className="text-slate-600">근거의 출처: {q.evidence_source || "(없음)"}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        {!q.approved && (
          <ActionForm action={approveQuestion}>
            {idField}
            <button data-testid="question-approve" className="rounded bg-green-600 px-3 py-1 text-white">
              승인
            </button>
          </ActionForm>
        )}
        {q.approved && (
          <ActionForm action={unapproveQuestion}>
            {idField}
            <button className="rounded border px-3 py-1">승인 취소</button>
          </ActionForm>
        )}
        <ActionForm action={deleteQuestion}>
          {idField}
          <button className="rounded border border-red-300 px-3 py-1 text-red-700">지우기</button>
        </ActionForm>
      </div>
      <details>
        <summary className="cursor-pointer text-slate-600">고치기(고치면 다시 초안이 됨)</summary>
        <ActionForm action={saveQuestion} className="space-y-2 pt-2">
          <input type="hidden" name="contest_id" value={contestId} />
          {idField}
          <QuestionFields q={q} />
          <button className="rounded border px-3 py-1">고친 내용 저장</button>
        </ActionForm>
      </details>
    </article>
  );
}
