"use client";

import { startAttempt } from "@/app/actions";
import { ActionForm } from "@/components/result";

// 응시 가능 여부(시각, 문항 수, 한 번만)는 누르는 순간 서버가 판정한다.
export function StartAttempt({ contestId }: { contestId: number }) {
  return (
    <ActionForm action={startAttempt}>
      <input type="hidden" name="contest_id" value={contestId} />
      <p className="mb-2 text-sm text-slate-600">
        응시는 한 번만 할 수 있고, 시작하면 5분 안에 제출해야 합니다. 응시 화면을 벗어난 횟수는 출제자에게 보입니다.
      </p>
      <button data-testid="start-attempt" className="rounded bg-blue-600 px-3 py-2 text-white">
        응시 시작
      </button>
    </ActionForm>
  );
}
