"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import type { ActionResult } from "@/app/actions";

// 화면마다 `result` 표지는 1개만 둔다. 모든 양식은 이 칸에 결과를 보인다.
const Ctx = createContext<(r: string) => void>(() => {});

export function ResultProvider({ children, initial = "" }: { children: ReactNode; initial?: string }) {
  const [text, setText] = useState(initial);
  return (
    <Ctx.Provider value={setText}>
      <p
        data-testid="result"
        role="status"
        aria-live="polite"
        className={`min-h-[1.5rem] rounded px-3 py-2 text-sm ${
          text.startsWith("막힘") || text.startsWith("실패")
            ? "bg-red-50 text-red-800"
            : text
              ? "bg-green-50 text-green-800"
              : ""
        }`}
      >
        {text}
      </p>
      {children}
    </Ctx.Provider>
  );
}

export function useResult() {
  return useContext(Ctx);
}

/** 서버 액션을 부르고 결과를 `result`에 보인 뒤 화면을 새로 그린다 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const setResult = useResult();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <form
      className={className}
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          try {
            const r = await action(fd);
            setResult(r.result);
            if (r.redirectTo) router.push(r.redirectTo);
            else router.refresh();
            if (resetOnSuccess && !r.result.startsWith("막힘") && !r.result.startsWith("실패")) form.reset();
          } catch {
            setResult("막힘: 서버에 연결하지 못함");
          }
        });
      }}
    >
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
    </form>
  );
}
