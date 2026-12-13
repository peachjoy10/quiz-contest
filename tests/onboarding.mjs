// 첫 로그인 뒤 역할을 고르면 머리줄에 이름·역할이 바로 보이는지(「역할 미정」이 남지 않는지)
// 사용: node --env-file=.env tests/onboarding.mjs [앱 주소]
// 실행마다 일회용 시험 계정(e2e-new-<시각>@example.test)을 만든다. 비밀번호는 무작위이며 출력하지 않는다.
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';

const BASE = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
const email = `e2e-new-${Date.now()}@example.test`;
const password = randomBytes(18).toString('base64url');
const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (error) throw error;

const b = await chromium.launch();
const p = await b.newPage();
await p.goto(`${BASE}/login`);
console.log('build-sha:', (await p.getByTestId('build-sha').textContent())?.trim());
await p.getByTestId('login-email').fill(email);
await p.getByTestId('login-password').fill(password);
await p.getByTestId('login-submit').click();
await p.waitForURL(/\/onboarding$/, { timeout: 20_000 });
console.log('로그인 뒤 이동:', new URL(p.url()).pathname);
await p.getByLabel(/표시 이름/).fill('시험용 신규 출제자');
await p.getByLabel('출제자').check();
await p.getByRole('button', { name: '정하기' }).click();
await p.getByTestId('contest-new').waitFor({ timeout: 20_000 });
await p.waitForTimeout(1500);
const header = (await p.locator('header').innerText()).replace(/\s+/g, ' ').trim();
console.log('역할을 정한 직후 머리줄:', header);
console.log(header.includes('역할 미정') ? 'FAIL 머리줄에 「역할 미정」이 남음' : 'PASS 머리줄에 이름·역할이 보임');
await b.close();
process.exitCode = header.includes('역할 미정') ? 1 : 0;
