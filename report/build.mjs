// 보고서 PDF 만들기(보고서 작성 지침: A4, 표제지·목차는 로마 숫자 아래 가운데,
// 본문은 아라비아 숫자 위 가운데, 장이 시작하는 쪽은 번호를 적지 않음)
// 사용: node report/build.mjs   → report/1933_보고서.pdf
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, 'src');
const out = join(here, 'build');
mkdirSync(out, { recursive: true });
const py = (...a) => execFileSync('python', ['-I', join(src, 'pdf_tools.py'), ...a], { stdio: 'inherit' });

const info = JSON.parse(readFileSync(join(src, 'info.json'), 'utf8'));
const css = readFileSync(join(src, 'style.css'), 'utf8');
const body = readFileSync(join(src, 'body.html'), 'utf8');
const page = (inner) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><base href="${pathToFileURL(src + '/').href}"><style>${css}</style></head><body>${inner}</body></html>`;

const browser = await chromium.launch();
async function pdf(html, file) {
  const p = await browser.newPage();
  const tmp = join(out, file.replace(/\.pdf$/, '.html'));
  writeFileSync(tmp, html);
  await p.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
  await p.pdf({ path: join(out, file), format: 'A4', preferCSSPageSize: true, printBackground: true });
  await p.close();
}

// 1) 본문
await pdf(page(body), 'body.pdf');
py('text', join(out, 'body.pdf'), join(out, 'body.json'));
const texts = JSON.parse(readFileSync(join(out, 'body.json'), 'utf8')).map((t) => t.replace(/\s+/g, ''));

// 2) 목차 항목과 쪽 찾기(본문 h1·h2 글자를 쪽 글에서 찾음)
const heads = [...body.matchAll(/<h([12])[^>]*>(.*?)<\/h\1>/g)].map((m) => ({ lvl: Number(m[1]), title: m[2].replace(/<[^>]+>/g, '') }));
let from = 0;
const chapterStarts = new Set();
for (const h of heads) {
  const key = h.title.replace(/\s+/g, '');
  const idx = texts.findIndex((t, i) => i >= from && t.includes(key));
  if (idx < 0) throw new Error(`쪽을 찾지 못함: ${h.title}`);
  h.page = idx + 1;
  from = idx;
  if (h.lvl === 1) chapterStarts.add(idx);
}
const missingNum = [...chapterStarts].map((i) => i + 1);
console.log('본문 쪽 수', texts.length, '/ 장 시작 쪽(번호 생략)', missingNum.join(', '));

// 3) 표제지·목차
const cover = `<div class="cover"><div class="title">${info.title}</div>
<table class="info">${[['과목명', info.course], ['보고서 번호', info.number], ['제출 기한', info.deadline], ['제출 일자', info.submitted], ['소속', info.affiliation], ['학번', info.studentNo], ['성명', info.name]]
  .map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table></div>`;
const toc = `<div class="toc"><h1>목차</h1><ol>${heads
  .map((h) => `<li class="l${h.lvl}"><span class="t">${h.title}</span><span class="dots"></span><span class="p">${h.page}</span></li>`)
  .join('')}</ol></div>`;
await pdf(page(cover + toc), 'front.pdf');
py('text', join(out, 'front.pdf'), join(out, 'front.json'));
const frontPages = JSON.parse(readFileSync(join(out, 'front.json'), 'utf8')).length;

// 4) 쪽 번호 겹칠 판 만들기
const roman = (n) => ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii'][n];
const overlay = (nums, pos) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:0}body{margin:0;font-family:"Malgun Gothic",sans-serif;font-size:10pt}
  .pg{width:210mm;height:297mm;position:relative;break-after:page}.n{position:absolute;left:0;right:0;text-align:center;${pos === 'top' ? 'top:12mm' : 'bottom:11mm'}}</style></head><body>${nums
    .map((n) => `<div class="pg"><div class="n">${n}</div></div>`)
    .join('')}</body></html>`;
const frontNums = Array.from({ length: frontPages }, (_, i) => (i === 0 ? '' : roman(i + 1)));
const bodyNums = texts.map((_, i) => (chapterStarts.has(i) ? '' : String(i + 1)));
for (const [name, nums, pos] of [['front-num', frontNums, 'bottom'], ['body-num', bodyNums, 'top']]) {
  const p = await browser.newPage();
  await p.setContent(overlay(nums, pos));
  await p.pdf({ path: join(out, `${name}.pdf`), format: 'A4', preferCSSPageSize: true });
  await p.close();
}
await browser.close();
py('stamp', join(out, 'front.pdf'), join(out, 'front-num.pdf'), join(out, 'front-stamped.pdf'));
py('stamp', join(out, 'body.pdf'), join(out, 'body-num.pdf'), join(out, 'body-stamped.pdf'));
const final = join(here, `${info.studentNo}_보고서.pdf`);
py('merge', final, join(out, 'front-stamped.pdf'), join(out, 'body-stamped.pdf'));
console.log('만듦:', final, `(표제지·목차 ${frontPages}쪽 + 본문 ${texts.length}쪽)`);
