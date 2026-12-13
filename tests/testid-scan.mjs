// 스킬 testid-check 3단계: 배포 앱의 화면마다 공고 2.6.11항 점검 코드를 그대로 실행한다.
// 사용: node --env-file=.env tests/testid-scan.mjs [앱 주소]
import { chromium } from 'playwright';
const BASE = (process.argv[2] ?? 'https://quiz-contest-5ff2.vercel.app').replace(/\/$/, '');
const pw = (k) => process.env[`GRADER_PASSWORD_${k}`] || process.env.GRADER_PASSWORD;
const NOTICE_CODE = `(() => {
  const ALL = ['login-email', 'login-password', 'login-submit', 'login-github', 'logout', 'contest-title',
    'contest-starts', 'contest-ends', 'contest-save', 'contest-new', 'question-body', 'question-choice-1',
    'question-choice-2', 'question-choice-3', 'question-choice-4', 'question-correct', 'question-save', 'source-text', 'source-save', 'ai-draft',
    'question-criterion', 'question-evidence', 'question-evidence-source', 'question-approve', 'contest-link', 'start-attempt',
    'attempt-question', 'answer-choice', 'leave-count', 'submit-answers', 'result', 'my-answers', 'my-score', 'my-answer-row',
    'my-choice', 'correct-choice', 'my-answers-link', 'leaderboard-row', 'rank', 'name', 'score', 'elapsed',
    'leaderboard-link', 'build-sha', 'submitter'];
  const here = [...new Set([...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')))];
  const ok = ALL.filter((t) => here.includes(t));
  const bad = here.filter((t) => !ALL.includes(t));
  return '① 이 화면에 있는 공고 표지 ' + ok.length + '개: ' + (ok.join(', ') || '없음') + ' ||| ② 공고에 없는 이름(오타 의심) ' + bad.length + '개: ' + (bad.join(', ') || '없음');
})()`;
const b = await chromium.launch();
async function scan(page, label) {
  console.log(`\n## ${label} (${new URL(page.url()).pathname})`);
  console.log((await page.evaluate(NOTICE_CODE)).replace(' ||| ', String.fromCharCode(10)));
}
async function login(email, password) {
  const p = await (await b.newContext()).newPage();
  await p.goto(`${BASE}/login`);
  await p.getByTestId('login-email').fill(email);
  await p.getByTestId('login-password').fill(password);
  await p.getByTestId('login-submit').click();
  await p.getByTestId('logout').waitFor();
  return p;
}
const anon = await (await b.newContext()).newPage();
await anon.goto(BASE);
console.log('build-sha:', await anon.getByTestId('build-sha').textContent());
await scan(anon, '외부인 첫 화면');
// 순위표 행이 있는(응시·제출이 끝난) 자동 시험 대회를 고른다
let href = null;
for (const h of await anon.getByTestId('contest-link').filter({ hasText: '자동 시험 대회' }).evaluateAll((els) => els.map((e) => e.getAttribute('href')))) {
  await anon.goto(BASE + h);
  if ((await anon.getByTestId('leaderboard-row').count()) > 0) { href = h; break; }
}
if (!href) throw new Error('순위표가 있는 대회가 없음');
await scan(anon, '외부인 대회 화면(응시·제출이 있는 대회)');
const s1 = await login('haewoong150+setter1@gmail.com', pw('SETTER1'));
await scan(s1, '출제자1 첫 화면');
await s1.goto(`${BASE}/contests/new`);
await scan(s1, '출제자1 대회 개최 화면');
await s1.goto(BASE + href);
await scan(s1, '출제자1 자기 대회 화면(초안·승인한 문항·응시 목록)');
const p1 = await login('haewoong150+player1@gmail.com', pw('PLAYER1'));
await p1.goto(BASE + href);
await scan(p1, '응시자1 대회 화면(제출함)');
await b.close();
