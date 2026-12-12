// 비교 페이지 /vs/ 300쪽을 정적 파일로 굽는다 — OPT-13 (12/3 PM 조건부 승인, 12/12 구현).
//   왜 정적: 12/6 무료 함수 한도(하루 10만) 초과로 review 가 9시간 404 였다. public/_routes.json 에서 /vs/* 를 함수 제외로 두어
//   방문 1건당 함수 호출 0·DB 조회 0. DB 읽기는 하루 1번 이 스크립트의 3요청(상품 200개씩)뿐이다.
//   짝 목록 lib/vs_pairs.js 는 판정일까지 고정. 둘 중 하나라도 비공개(판매 종료)면 그날은 만들지 않는다(→ 404).
//   실패하거나 절반도 못 만들면 어제 파일을 그대로 두고 끝낸다.
//   node --env-file=<.env> review_site/scripts/build_vs.mjs [--dry]   (--dry: 파일을 쓰지 않고 집계만)
//   만드는 것: public/vs/{A}-{B}/index.html · public/vs/404.html · public/vs/sitemap.xml · public/_data/vs.json(분류 → 비교 링크)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VS_PAIRS } from '../lib/vs_pairs.js';
import { renderVs, renderVs404, names, vsPath } from '../lib/vs.js';
import { SITE } from '../lib/render.js';

const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const DRY = process.argv.includes('--dry');
const { SUPABASE_URL: SB, SUPABASE_SERVICE_KEY: SK } = process.env;
if (!SB || !SK) { console.error('[build_vs] SUPABASE_URL / SUPABASE_SERVICE_KEY 필요'); process.exit(1); }

const COLS = ['product_id', 'name', 'score', 'cat_path', 'reviews:review_count', 'img:data->imgs->0',
  ...['price', 'discount', 'rating', 'pricePct', 'leafN', 'leaf', 'cats', 'label', 'brand', 'store', 'checks', 'unfit', 'checkedAt'].map((k) => `${k}:data->${k}`)].join(',');

const pairs = VS_PAIRS.map((s) => s.split('-'));
const ids = pairs.flat();
const byId = new Map();
for (let i = 0; i < ids.length; i += 200) {
  const r = await fetch(`${SB}/rest/v1/product_pages?published=eq.true&product_id=in.(${ids.slice(i, i + 200).join(',')})&select=${COLS}`, { headers: { apikey: SK, Authorization: `Bearer ${SK}` } });
  if (!r.ok) { console.error(`[build_vs] 조회 실패 HTTP ${r.status} — 어제 파일 유지`); process.exit(1); }
  for (const x of await r.json()) if (x.price) byId.set(String(x.product_id), x);
}

const pages = [], links = {};
for (const [ia, ib] of pairs) {
  const a = byId.get(ia), b = byId.get(ib);
  if (!a || !b) continue;
  const href = vsPath(a, b);
  pages.push({ href, html: renderVs(a, b), lastmod: [a.checkedAt, b.checkedAt].sort().pop() });
  links[a.cat_path] = { href, title: names(a, b).join(' vs ') };
}
console.log(`[build_vs] 짝 ${pairs.length} · 만든 쪽 ${pages.length} · 판매 종료 등으로 뺀 짝 ${pairs.length - pages.length}${DRY ? ' (dry: 쓰지 않음)' : ''}`);
if (pages.length < pairs.length / 2) { console.error('[build_vs] 절반 미만 — 어제 파일 유지'); process.exit(1); }
if (DRY) process.exit(0);

const dir = path.join(PUB, 'vs');
fs.rmSync(dir, { recursive: true, force: true });
for (const p of pages) {
  fs.mkdirSync(path.join(PUB, p.href), { recursive: true });
  fs.writeFileSync(path.join(PUB, p.href, 'index.html'), p.html);
}
fs.writeFileSync(path.join(dir, '404.html'), renderVs404());
fs.writeFileSync(path.join(dir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((p) => `<url><loc>${SITE.origin}${p.href}</loc><lastmod>${p.lastmod}</lastmod></url>`).join('')}</urlset>`);
fs.mkdirSync(path.join(PUB, '_data'), { recursive: true });
fs.writeFileSync(path.join(PUB, '_data/vs.json'), JSON.stringify(links));
