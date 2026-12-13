// 앱 전체 흐름 자동 시험(시험 계획 A·B 항목). 채점 프로그램처럼 data-testid로만 화면을 다룬다.
// 사용: node --env-file=.env tests/e2e.mjs [앱 주소]     (기본 http://localhost:3000)
// 비밀번호는 .env에서 읽고 출력하지 않는다. 전체 약 15분(시작 대기, 5분 제한, 정답 공개 대기).
import { chromium } from 'playwright';

const BASE = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const pw = (k) => process.env[`GRADER_PASSWORD_${k}`] || process.env.GRADER_PASSWORD;
const ACC = {
  setter1: ['haewoong150+setter1@gmail.com', pw('SETTER1')],
  setter2: ['haewoong150+setter2@gmail.com', pw('SETTER2')],
  player1: ['haewoong150+player1@gmail.com', pw('PLAYER1')],
  player2: ['haewoong150+player2@gmail.com', pw('PLAYER2')],
  player3: ['haewoong150+player3@gmail.com', pw('PLAYER3')],
};

const SOURCE = [
  '가상의 나라 루미아의 수도는 벨렌이다.',
  '루미아에서 가장 긴 강은 2020년 측량 기준 길이 812킬로미터인 오른강이다.',
  '루미아의 국화는 은방울꽃이다.',
  '루미아는 1901년에 건국되었다.',
  '루미아의 화폐 단위는 루멘이다.',
  '루미아 국기는 파란색과 흰색으로 이루어져 있다.',
].join(' ');

const GOOD = [
  { body: '루미아의 수도는 어디인가?', choices: ['벨렌', '오른', '루멘', '카사'], correct: 1, criterion: '', evidence: '가상의 나라 루미아의 수도는 벨렌이다.', src: '시험용 가상 자료' },
  { body: '루미아에서 길이가 가장 긴 강은?', choices: ['벨렌강', '오른강', '카사강', '루멘강'], correct: 2, criterion: '강의 길이, 2020년 측량 기준', evidence: '루미아에서 가장 긴 강은 2020년 측량 기준 길이 812킬로미터인 오른강이다.', src: '시험용 가상 자료' },
  { body: '루미아의 국화는?', choices: ['장미', '튤립', '은방울꽃', '무궁화'], correct: 3, criterion: '', evidence: '루미아의 국화는 은방울꽃이다.', src: '시험용 가상 자료' },
  { body: '루미아가 건국된 해는?', choices: ['1899년', '1910년', '1945년', '1901년'], correct: 4, criterion: '', evidence: '루미아는 1901년에 건국되었다.', src: '시험용 가상 자료, 연도' },
  { body: '루미아의 화폐 단위는?', choices: ['루멘', '벨', '오르', '달러'], correct: 1, criterion: '', evidence: '루미아의 화폐 단위는 루멘이다.', src: '시험용 가상 자료' },
];
const BAD = [
  { why: '최상급+판단 기준 없음', body: '루미아 최대의 강 이름은?', choices: ['오른강', '벨렌강', '카사강', '루멘강'], correct: 1, criterion: '', evidence: '루미아에서 가장 긴 강은 2020년 측량 기준 길이 812킬로미터인 오른강이다.', src: '시험용 가상 자료' },
  { why: '근거가 자료에 없음', body: '루미아 수도의 이름은?', choices: ['벨렌', '오른', '루멘', '카사'], correct: 1, criterion: '', evidence: '루미아의 수도는 큰 도시이다.', src: '시험용 가상 자료' },
  { why: '근거 출처 없음', body: '루미아의 꽃은?', choices: ['장미', '튤립', '은방울꽃', '무궁화'], correct: 3, criterion: '', evidence: '루미아의 국화는 은방울꽃이다.', src: '' },
  { why: '선택지 중복', body: '루미아의 돈 단위는?', choices: ['루멘', '루멘', '오르', '달러'], correct: 1, criterion: '', evidence: '루미아의 화폐 단위는 루멘이다.', src: '시험용 가상 자료' },
];

let pass = 0;
let fail = 0;
const t0 = Date.now();
const stamp = () => `[${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s]`;
function check(id, ok, detail = '') {
  ok ? pass++ : fail++;
  console.log(`${stamp()} ${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`);
}
// SHOTS=폴더 를 주면 길목마다 전체 화면을 찍는다(보고서용)
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (when, label) => {
  const ms = when - Date.now();
  if (ms > 0) {
    console.log(`${stamp()} … ${label}까지 ${Math.ceil(ms / 1000)}초 기다림`);
    await sleep(ms);
  }
};
const kst = (d) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 16);

const browser = await chromium.launch();
async function session(name) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  if (name) {
    await page.goto(`${BASE}/login`);
    await page.getByTestId('login-email').fill(ACC[name][0]);
    await page.getByTestId('login-password').fill(ACC[name][1]);
    await page.getByTestId('login-submit').click();
    await page.getByTestId('logout').waitFor({ timeout: 20_000 });
  }
  return page;
}
const resultText = async (page) => ((await page.getByTestId('result').first().textContent()) ?? '').trim();
/** 단추를 누르고 서버 응답을 기다린 뒤 result 글을 돌려준다 */
async function act(page, locator, timeout = 40_000) {
  await locator.waitFor({ state: 'visible', timeout: 20_000 });
  const before = await resultText(page).catch(() => '');
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST', { timeout }),
    locator.click(),
  ]);
  // 다른 요청(이탈 기록 등)의 응답일 수 있으므로, result 글이 바뀔 때까지 최대 10초 더 기다린다
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    const now = await resultText(page).catch(() => '');
    if (now && now !== before) return now;
  }
  return resultText(page);
}
async function fillQuestion(page, q) {
  await page.getByTestId('question-body').fill(q.body);
  for (let i = 0; i < 4; i++) await page.getByTestId(`question-choice-${i + 1}`).fill(q.choices[i]);
  await page.getByTestId('question-correct').selectOption(String(q.correct));
  await page.getByTestId('question-criterion').fill(q.criterion);
  await page.getByTestId('question-evidence').fill(q.evidence);
  await page.getByTestId('question-evidence-source').fill(q.src);
  return act(page, page.getByTestId('question-save'));
}
const card = (page, body) => page.locator('article').filter({ has: page.locator('p', { hasText: body }) });

try {
  // ── 준비 ──
  const s1 = await session('setter1');
  const s2 = await session('setter2');
  const p1 = await session('player1');
  const p2 = await session('player2');
  const p3 = await session('player3');
  const anon = await session(null);
  check('A0 채점용 계정 5개 로그인', true);

  const now = Date.now();
  const start = new Date(Math.ceil((now + 4 * 60_000) / 60_000) * 60_000); // 4분 뒤 정각 분
  const end = new Date(start.getTime() + 6 * 60_000); // 최소 길이 6분
  const reveal = new Date(end.getTime() + 5 * 60_000);

  // 규칙: 길이·과거 시작·응시자 개최
  await s1.goto(`${BASE}/`);
  await s1.getByTestId('contest-new').click();
  await s1.getByTestId('contest-title').fill('시험 대회(5분 길이)');
  await s1.getByTestId('contest-starts').fill(kst(start));
  await s1.getByTestId('contest-ends').fill(kst(new Date(start.getTime() + 5 * 60_000)));
  check('B3 길이 5분 대회 막힘', (await act(s1, s1.getByTestId('contest-save'))).startsWith('막힘'));
  await s1.getByTestId('contest-ends').fill(kst(new Date(start.getTime() + 25 * 3600_000)));
  check('B3 길이 25시간 대회 막힘', (await act(s1, s1.getByTestId('contest-save'))).startsWith('막힘'));
  await s1.getByTestId('contest-starts').fill(kst(new Date(now - 24 * 3600_000)));
  await s1.getByTestId('contest-ends').fill(kst(new Date(now - 23 * 3600_000)));
  check('B4 어제 시작 대회 막힘', (await act(s1, s1.getByTestId('contest-save'))).startsWith('막힘'));

  await p1.goto(`${BASE}/contests/new`);
  await p1.getByTestId('contest-title').fill('응시자가 연 대회');
  await p1.getByTestId('contest-starts').fill(kst(start));
  await p1.getByTestId('contest-ends').fill(kst(end));
  check('B1 응시자의 대회 개최 막힘', (await act(p1, p1.getByTestId('contest-save'))).startsWith('막힘'));

  // A1 대회 개최
  await s1.getByTestId('contest-title').fill(`자동 시험 대회 ${kst(start)}`);
  await s1.getByTestId('contest-starts').fill(kst(start));
  await s1.getByTestId('contest-ends').fill(kst(end));
  await act(s1, s1.getByTestId('contest-save'));
  await s1.waitForURL(/\/contests\/\d+$/, { timeout: 15_000 });
  const contestUrl = s1.url();
  const contestId = contestUrl.match(/(\d+)$/)[1];
  await anon.goto(`${BASE}/`);
  check('A1 대회 개최 → 첫 화면 목록에 contest-link', (await anon.locator(`[data-testid="contest-link"][href="/contests/${contestId}"]`).count()) === 1);
  const hh = String((start.getUTCHours() + 9) % 24).padStart(2, '0');
  check('B20 시각을 한국 시각으로 저장·표시', (await s1.locator('dl').textContent()).includes(`${hh}:${String(start.getUTCMinutes()).padStart(2, '0')}:00`), `기대 ${hh}시`);

  // 자료, 문항, 승인
  await s1.getByTestId('source-text').fill(SOURCE);
  check('자료 저장', (await act(s1, s1.getByTestId('source-save'))).startsWith('저장'));
  for (const q of GOOD) await fillQuestion(s1, q);
  for (const q of BAD) await fillQuestion(s1, q);
  for (const q of BAD) {
    const r = await act(s1, card(s1, q.body).getByTestId('question-approve'));
    check(`B8/B9 승인 막힘: ${q.why}`, r.startsWith('막힘'), r);
  }
  for (const q of GOOD) {
    const r = await act(s1, card(s1, q.body).getByTestId('question-approve'));
    // 승인 뒤 화면이 새로 그려질 때까지 기다린 다음, 그 카드에 승인 단추가 없는지 본다
    const gone = await card(s1, q.body).getByTestId('question-approve').waitFor({ state: 'detached', timeout: 15_000 }).then(() => true, () => false);
    check(`A2 승인: ${q.body}`, r.startsWith('저장') && gone, r);
  }

  await shot(s1, 'app-1-setter-contest');
  // A8 AI 초안(성공 또는 「실패」)
  const ai = await act(s1, s1.getByTestId('ai-draft'), 70_000);
  check('A8 AI 초안 → 초안 생김 또는 실패 안내', ai.startsWith('저장') || ai.startsWith('실패'), ai.slice(0, 120));

  // B2 다른 출제자는 문항 넣기 칸이 없음
  await s2.goto(contestUrl);
  check('B2 남의 대회에는 문항 넣기·승인 칸 없음', (await s2.getByTestId('question-save').count()) === 0 && (await s2.getByTestId('question-approve').count()) === 0);
  check('B18 출제자에게 응시 시작 단추 없음', (await s1.getByTestId('start-attempt').count()) === 0 && (await s2.getByTestId('start-attempt').count()) === 0);

  // B6 승인 4개 대회(출제자2)
  await s2.goto(`${BASE}/contests/new`);
  await s2.getByTestId('contest-title').fill(`승인 4개 대회 ${kst(start)}`);
  await s2.getByTestId('contest-starts').fill(kst(start));
  await s2.getByTestId('contest-ends').fill(kst(end));
  await act(s2, s2.getByTestId('contest-save'));
  await s2.waitForURL(/\/contests\/\d+$/);
  const contest4Url = s2.url();
  await s2.getByTestId('source-text').fill(SOURCE);
  await act(s2, s2.getByTestId('source-save'));
  for (const q of GOOD.slice(0, 4)) {
    const saved = await fillQuestion(s2, q);
    const ok = await act(s2, card(s2, q.body).getByTestId('question-approve'));
    if (!saved.startsWith('저장') || !ok.startsWith('저장')) check(`출제자2 문항 준비: ${q.body}`, false, `${saved} / ${ok}`);
  }

  // B7 시작 전 응시
  await p1.goto(contestUrl);
  await shot(p1, 'app-2-blocked-before-start');
  check('B7 시작 전 응시 시작 막힘', (await act(p1, p1.getByTestId('start-attempt'))).startsWith('막힘'));

  await until(start.getTime() + 3_000, '대회 시작');

  // B5 시작 뒤 변경 금지
  await s1.goto(contestUrl);
  await s1.getByTestId('question-body').fill('시작 뒤 추가한 문항');
  for (let i = 1; i <= 4; i++) await s1.getByTestId(`question-choice-${i}`).fill(`보기${i}`);
  check('B5 시작 뒤 문항 추가 막힘', (await act(s1, s1.getByTestId('question-save'))).startsWith('막힘'));
  check('B5 시작 뒤 승인 취소 막힘', (await act(s1, card(s1, GOOD[0].body).getByRole('button', { name: '승인 취소' }))).startsWith('막힘'));
  check('B5 시작 뒤 초안 승인 막힘', (await act(s1, card(s1, BAD[0].body).getByTestId('question-approve'))).startsWith('막힘'));
  check('B5 시작 뒤 문항 삭제 막힘', (await act(s1, card(s1, GOOD[1].body).getByRole('button', { name: '지우기' }))).startsWith('막힘'));

  await p1.goto(contest4Url);
  check('B6 승인 4개 대회 응시 막힘', (await act(p1, p1.getByTestId('start-attempt'))).startsWith('막힘'));

  // player3: 지각 시험용으로 먼저 시작
  await p3.goto(contestUrl);
  await act(p3, p3.getByTestId('start-attempt'));
  await p3.waitForURL(/attempt$/);
  const p3Started = Date.now();

  // A3 player1 응시
  await p1.goto(contestUrl);
  await act(p1, p1.getByTestId('start-attempt'));
  await p1.waitForURL(/attempt$/);
  const qs = p1.getByTestId('attempt-question');
  check('A3 응시 화면에 문항 5개 전체', (await qs.count()) === 5);
  let inside = true;
  for (let i = 0; i < 5; i++) inside &&= (await qs.nth(i).getByTestId('answer-choice').count()) === 4;
  check('선택지 4개가 각 attempt-question 안에', inside);
  const order1 = await qs.allTextContents();
  await p1.reload();
  check('B10 새로 고침해도 같은 응시(순서 같음)', JSON.stringify(await p1.getByTestId('attempt-question').allTextContents()) === JSON.stringify(order1));
  await p1.goto(contestUrl);
  check('B10 응시 중 재입장: 새 응시 단추 없음', (await p1.getByTestId('start-attempt').count()) === 0);
  await p1.getByRole('link', { name: '이어 풀기' }).click();
  await p1.waitForURL(/attempt$/);

  // B14 화면 이탈 2번(다른 탭으로 옮겨 감)
  for (let i = 0; i < 2; i++) {
    const other = await p1.context().newPage();
    await other.goto(`${BASE}/`);
    await other.bringToFront();
    await p1.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(800);
    await other.close();
    await p1.bringToFront();
    await p1.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await sleep(500);
  }
  await shot(p1, 'app-3-attempt');
  check('B14 응시자에게 「2번 벗어났습니다」(바로)', (await p1.innerText('body')).includes('2번 벗어났습니다'));
  // 이탈 기록 요청이 서버에서 모두 끝날 때까지 기다린 뒤 제출(서버 액션은 차례로 처리됨)
  await p1.waitForLoadState('networkidle');

  // 정답 고르기
  const answer = async (page, rightCount) => {
    const list = page.getByTestId('attempt-question');
    const n = await list.count();
    for (let i = 0; i < n; i++) {
      const item = list.nth(i);
      const text = await item.textContent();
      const q = GOOD.find((g) => text.includes(g.body));
      const want = i < rightCount ? q.choices[q.correct - 1] : q.choices[q.correct % 4];
      await item.getByTestId('answer-choice').filter({ hasText: want }).first().click();
    }
  };
  await answer(p1, 5);
  const r1 = await act(p1, p1.getByTestId('submit-answers'));
  await shot(p1, 'app-4-submitted');
  check('A3 제출 → result 「제출」', r1.startsWith('제출'), r1);
  check('B11 제출 뒤 제출 단추 없음', (await p1.getByTestId('submit-answers').count()) === 0);

  // player2: 섞기 비교, 3개 맞힘
  await p2.goto(contestUrl);
  await act(p2, p2.getByTestId('start-attempt'));
  await p2.waitForURL(/attempt$/);
  const order2 = await p2.getByTestId('attempt-question').allTextContents();
  check('B13 응시자마다 문항·선택지 순서가 다름', JSON.stringify(order1) !== JSON.stringify(order2));
  await answer(p2, 3);
  const r2 = await act(p2, p2.getByTestId('submit-answers'));
  check('player2 제출', r2.startsWith('제출'), r2);

  // A4, B15 내 답안(공개 전)
  await p1.goto(contestUrl);
  const mine = p1.getByTestId('my-answers');
  await shot(p1, 'app-5-my-answers-before');
  check('A4 내 점수 5', ((await mine.getByTestId('my-score').textContent()) ?? '').trim() === '5');
  const rows = mine.getByTestId('my-answer-row');
  check('A4 내 답안 행 5개, my-choice 5개', (await rows.count()) === 5 && (await mine.getByTestId('my-choice').count()) === 5);
  const rowText = (await rows.allTextContents()).join(' ');
  check('B15 공개 전 행에 정답·맞고 틀림 글 없음', !/정답|오답|맞음|틀림|✓/.test(rowText) && (await mine.getByTestId('correct-choice').count()) === 0);

  // A5, A6 순위표
  await anon.goto(`${BASE}/`);
  await anon.locator(`[data-testid="contest-link"][href="/contests/${contestId}"]`).click();
  await anon.waitForURL(contestUrl);
  const lb = anon.getByTestId('leaderboard-row');
  const lbRows = [];
  for (let i = 0; i < (await lb.count()); i++) {
    const r = lb.nth(i);
    lbRows.push({
      rank: (await r.getByTestId('rank').textContent()).trim(),
      name: (await r.getByTestId('name').textContent()).trim(),
      score: (await r.getByTestId('score').textContent()).trim(),
      elapsed: (await r.getByTestId('elapsed').textContent()).trim(),
    });
  }
  console.log('     순위표:', JSON.stringify(lbRows));
  await shot(anon, 'app-6-leaderboard-anon');
  check('A6 외부인이 첫 화면→대회 화면에서 순위표 봄', lbRows.length === 2);
  check('A5 순위·점수·시간은 숫자만, 1위 응시자1 5점', lbRows.every((r) => /^\d+$/.test(r.rank + r.score + r.elapsed)) && lbRows[0]?.name === '응시자1' && lbRows[0]?.score === '5');
  // 화면에 보이는 글과 HTML 원문 모두에서 이메일 꼴 문자열을 찾는다('@'만 찾으면 스크립트·CSS 글자에 걸림)
  const emailLike = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/;
  check('순위표에 이메일 없음', !emailLike.test(await anon.innerText('body')) && !emailLike.test(await anon.content()));

  // 출제자 응시 목록
  await s1.goto(contestUrl);
  const leaves = await s1.getByTestId('leave-count').allTextContents();
  await shot(s1, 'app-7-setter-attempts');
  check('B14 출제자 응시 목록 leave-count(응시자1=2)', JSON.stringify([...leaves].sort()) === JSON.stringify(['0', '0', '2']), JSON.stringify(leaves));

  // B10 제출 뒤 다시 응시 불가
  check('B10 제출 뒤 새 응시 단추 없음', (await p1.getByTestId('start-attempt').count()) === 0);

  // B12 지각: 시작 300초 + 15초 뒤 응시 화면에 다시 들어와 제출
  await until(p3Started + 315_000, '응시자3 제한 시간 + 15초');
  await p3.goto(`${contestUrl}/attempt`);
  check('B12 제한 시간 뒤에도 문항과 선택지 남아 있음', (await p3.getByTestId('attempt-question').count()) === 5 && (await p3.getByTestId('answer-choice').count()) === 20);
  await answer(p3, 5);
  const r3 = await act(p3, p3.getByTestId('submit-answers'));
  await shot(p3, 'app-8-late');
  check('B12 지각 제출 → result 「지각」', r3.startsWith('지각'), r3);
  await anon.reload();
  check('B12 지각은 순위표 제외', !(await anon.getByTestId('leaderboard-row').allTextContents()).join(' ').includes('응시자3'));
  await p3.goto(contestUrl);
  check('B12 지각 점수 0', ((await p3.getByTestId('my-score').textContent()) ?? '').trim() === '0');

  // B7 종료 뒤 응시 시작(출제자2 대회의 응시자3은 아직 응시 안 함 — 승인 4개라 막힘이므로 대신 시각만 확인)
  await until(end.getTime() + 3_000, '대회 종료');
  await p2.goto(contest4Url);
  check('B7 종료 뒤 응시 시작 막힘', (await act(p2, p2.getByTestId('start-attempt'))).startsWith('막힘'));

  // B16 정답 공개 뒤
  await until(reveal.getTime() + 3_000, '정답 공개 시각');
  await p1.goto(contestUrl);
  await shot(p1, 'app-9-my-answers-after');
  check('B16 공개 뒤 correct-choice 5개', (await p1.getByTestId('correct-choice').count()) === 5);
} catch (e) {
  fail++;
  console.log(`${stamp()} FAIL 시험 중단 — ${e.message.split('\n')[0]}`);
} finally {
  await browser.close();
  console.log(`\n결과: PASS ${pass}, FAIL ${fail} (앱 ${BASE})`);
  process.exitCode = fail ? 1 : 0;
}
