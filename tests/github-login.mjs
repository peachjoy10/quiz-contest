// 기본 기능 ⑦: 깃허브 로그인 단추가 깃허브 인증 화면으로 이어지는지(로그인은 하지 않음)
// 사용: node tests/github-login.mjs [앱 주소]
import { chromium } from 'playwright';
const BASE = (process.argv[2] ?? 'https://quiz-contest-5ff2.vercel.app').replace(/\/$/, '');
const b = await chromium.launch();
const p = await b.newPage();
await p.goto(BASE);
console.log('build-sha:', await p.getByTestId('build-sha').textContent());
await Promise.all([p.waitForURL(/github\.com/, { timeout: 30_000 }), p.getByTestId('login-github').click()]);
const u = new URL(p.url());
console.log('이동한 곳:', u.origin + u.pathname);
const inner = u.searchParams.get('return_to') ? new URL(u.searchParams.get('return_to'), u.origin) : u;
console.log('client_id 있음:', !!inner.searchParams.get('client_id'));
console.log('깃허브가 돌려보낼 주소(redirect_uri):', inner.searchParams.get('redirect_uri'));
console.log(u.hostname === 'github.com' ? 'PASS 깃허브 인증 화면으로 이어짐' : 'FAIL');
await b.close();
