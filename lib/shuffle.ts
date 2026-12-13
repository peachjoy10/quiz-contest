import { randomInt } from "node:crypto";

// 서버에서 섞는다(브라우저가 순서를 정하지 않음).
export function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
