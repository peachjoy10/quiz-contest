// 시각 입력은 한국 시각으로 해석하고, 화면에도 한국 시각으로 보인다.
export const LIMIT_SECONDS = 300; // 응시 제한 시간 5분(공고 2.2-5)

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

/** `2026-12-15T09:00`(한국 시각) 또는 `2026-12-15T09:00:00+09:00`을 Date로. 형식이 틀리면 null */
export function parseKst(input: unknown): Date | null {
  if (typeof input !== "string") return null;
  const s = input.trim();
  let iso: string | null = null;
  const m = LOCAL.exec(s);
  if (m) iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}+09:00`;
  else if (WITH_OFFSET.test(s)) iso = s;
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  // 없는 날짜·시각(2월 31일, 24시 등)을 다음 날로 넘겨 받지 않도록, 적힌 날짜·시각이 그대로인지 확인
  const [, y, mo, da, h, mi] = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso)!;
  const offset = /([+-])(\d{2}):(\d{2})$/.exec(iso);
  const offMin = offset ? (offset[1] === "-" ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) : 0;
  const wall = new Date(d.getTime() + offMin * 60_000).toISOString();
  return wall.slice(0, 16) === `${y}-${mo}-${da}T${h}:${mi}` ? d : null;
}

const fmt = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function showKst(d: Date | string): string {
  return `${fmt.format(new Date(d))} (한국 시각)`;
}

/** datetime-local 칸의 기본값용 `YYYY-MM-DDTHH:mm`(한국 시각) */
export function toLocalInput(d: Date | string): string {
  const t = new Date(new Date(d).getTime() + 9 * 3600_000);
  return t.toISOString().slice(0, 16);
}
