"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { recordLeave, submitAnswers } from "@/app/actions";
import { useResult } from "@/components/result";

export type ShownQuestion = { id: string; body: string; choices: string[] };

export function AttemptForm(props: {
  attemptId: string;
  contestId: number;
  title: string;
  questions: ShownQuestion[];
  secondsLeft: number;
  leaveCount: number;
}) {
  const { attemptId, questions } = props;
  const storeKey = `qz-attempt-${attemptId}`;
  const setResult = useResult();
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [leaves, setLeaves] = useState(props.leaveCount);
  const [left, setLeft] = useState(props.secondsLeft);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const away = useRef(false);
  const doneRef = useRef(false);

  // 새로 고침해도 고른 답이 남게(같은 응시를 이어 풂)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) ?? "{}");
      // 서버 렌더와 맞추려고 하이드레이션 뒤에 브라우저 저장값을 읽는다.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved && typeof saved === "object") setPicked(saved);
    } catch {}
  }, [storeKey]);

  // 남은 시간 표시(판정은 서버 시각으로 함)
  useEffect(() => {
    const t0 = Date.now();
    const base = props.secondsLeft;
    const timer = setInterval(() => setLeft(base - Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [props.secondsLeft]);

  // 응시 화면을 벗어난 횟수 기록(막지 않고 기록만 함). 탭 전환과 창 전환을 한 번으로 셈.
  // 새로 고침·주소 이동 때도 브라우저가 pagehide 다음에 visibilitychange(hidden)를 보내므로,
  // 페이지를 떠나는 중에는 세지 않는다(공고 2.2-8은 다른 탭·창으로 옮겨 간 것만 셈).
  useEffect(() => {
    let unloading = false;
    const onPageHide = () => {
      unloading = true;
    };
    const onPageShow = () => {
      unloading = false;
    };
    const leave = () => {
      if (unloading || away.current || doneRef.current) return;
      away.current = true;
      // 화면 안내는 바로 올리고(서버 요청은 차례로 처리되어 늦을 수 있음), 서버가 센 값이 오면 큰 쪽으로 맞춘다.
      setLeaves((l) => l + 1);
      recordLeave(attemptId).then((n) => {
        if (typeof n === "number") setLeaves((l) => Math.max(l, n));
      });
    };
    const back = () => {
      if (document.visibilityState === "visible" && document.hasFocus()) away.current = false;
    };
    const onVis = () => (document.visibilityState === "hidden" ? leave() : back());
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", back);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", back);
    };
  }, [attemptId]);

  const pick = (qid: string, pos: number) => {
    const next = { ...picked, [qid]: pos };
    setPicked(next);
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
    } catch {}
  };

  const submit = () =>
    start(async () => {
      try {
        const r = await submitAnswers(attemptId, picked);
        setResult(r.result);
        if (!r.result.startsWith("막힘") || r.result.includes("이미 제출")) {
          doneRef.current = true;
          setDone(true);
          try {
            localStorage.removeItem(storeKey);
          } catch {}
        }
      } catch {
        setResult("막힘: 서버에 연결하지 못함");
      }
    });

  const mm = Math.max(0, Math.floor(left / 60));
  const ss = Math.max(0, left % 60);

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 space-y-1 rounded-lg border bg-white p-3">
        <h1 className="font-bold">{props.title} — 응시 중</h1>
        <p className={left <= 0 ? "font-semibold text-red-700" : ""}>
          {left > 0
            ? `남은 시간 ${mm}분 ${String(ss).padStart(2, "0")}초`
            : "제한 시간(5분)이 지났습니다. 지금 내면 지각 제출로 0점이 됩니다."}
        </p>
        <p className="text-sm text-amber-800">
          응시 화면을 {leaves}번 벗어났습니다. 이 횟수는 출제자에게 보입니다.
        </p>
      </div>

      <ol className="space-y-4">
        {questions.map((q, i) => (
          <li key={q.id} data-testid="attempt-question" className="rounded-lg border bg-white p-3">
            <p className="mb-2 font-medium">
              {i + 1}. {q.body}
            </p>
            <div className="grid gap-1">
              {q.choices.map((c, j) => (
                <label
                  key={j}
                  data-testid="answer-choice"
                  className={`flex cursor-pointer items-center gap-2 rounded border px-2 py-1 ${
                    picked[q.id] === j + 1 ? "border-blue-500 bg-blue-50" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name={`q-${q.id}`}
                    checked={picked[q.id] === j + 1}
                    onChange={() => pick(q.id, j + 1)}
                    disabled={done}
                  />
                  {c}
                </label>
              ))}
            </div>
          </li>
        ))}
      </ol>

      {done ? (
        <Link href={`/contests/${props.contestId}`} className="inline-block rounded bg-slate-800 px-3 py-2 text-white">
          대회 화면에서 내 답안 보기
        </Link>
      ) : (
        <button
          data-testid="submit-answers"
          onClick={submit}
          disabled={pending}
          className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {pending ? "제출하는 중…" : "답안 제출"}
        </button>
      )}
    </div>
  );
}
