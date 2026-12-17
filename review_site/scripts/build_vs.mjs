// 비교 페이지 /vs/ 300쪽을 정적 파일로 굽는다 — OPT-13 (12/3 PM 조건부 승인, 12/12 구현).
//   왜 정적: 12/6 무료 함수 한도(하루 10만) 초과로 review 가 9시간 404 였다. public/_routes.json 에서 /vs/* 를 함수 제외로 두어
//   방문 1건당 함수 호출 0·DB 조회 0. DB 읽기는 하루 1번 이 스크립트의 3요청(상품 200개씩)뿐이다.
//   짝 목록 lib/vs_pairs.js 는 판정일까지 고정. 둘 중 하나라도 비공개면 그날은 만들지 않고, 주소는 그 분류 /c/ 로 302(분류를 모르거나 없으면 404).
//     302 는 정적 public/_redirects 라 방문당 함수 호출·DB 조회가 없다. 대조군 짝은 이 스크립트가 모르므로 늘 404 다.
//   조회 실패·만든 쪽 0·상태를 확인 못 한 짝이 직전 쪽 수의 절반 이상이면 어제 파일을 그대로 두고 끝낸다(12/13, lib/vs_files.js keepReason).
//   끄기(되돌리기): lib/vs.js VS_ENABLED=false → 다음 06:10 실행이 만든 파일을 모두 지운다(lib/vs_files.js).
//   node --env-file=<.env> review_site/scripts/build_vs.mjs [--dry]   (--dry: 파일을 쓰거나 지우지 않고 집계만)
//   만드는 것: public/vs/{A}-{B}/index.html · public/vs/404.html · public/vs/sitemap.xml · public/_data/vs.json(분류 → 비교 링크) · public/_redirects
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VS_PAIRS } from '../lib/vs_pairs.js';
import { VS_ENABLED, renderVs, renderVs404, names, vsPath } from '../lib/vs.js';
import { cleanVs, writeVs, keepReason, redirectLines } from '../lib/vs_files.js';
import { SITE } from '../lib/render.js';

const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
const DRY = process.argv.includes('--dry');
const stop = (m) => { console.error(`[build_vs] ${m}`); process.exit(1); };

if (!VS_ENABLED) {
  try {
    const r = cleanVs(PUB, { dry: DRY });
    console.log(`[build_vs] 꺼짐(VS_ENABLED=false) · 정리 파일 ${r.files} · 폴더 ${r.dirs}${DRY ? ' (dry: 지우지 않음)' : ''}`);
  } catch (e) { stop(e.message); }
  process.exit(0);
}

const { SUPABASE_URL: SB, SUPABASE_SERVICE_KEY: SK } = process.env;
if (!SB || !SK) stop('SUPABASE_URL / SUPABASE_SERVICE_KEY 필요');

const COLS = ['product_id', 'published', 'name', 'score', 'cat_path', 'reviews:review_count', 'img:data->imgs->0',
  ...['price', 'discount', 'rating', 'pricePct', 'leafN', 'leaf', 'cats', 'label', 'brand', 'store', 'checks', 'unfit', 'checkedAt'].map((k) => `${k}:data->${k}`)].join(',');

const pairs = VS_PAIRS.map((s) => s.split('-'));
const ids = pairs.flat();
const byId = new Map();
for (let i = 0; i < ids.length; i += 200) {
  const r = await fetch(`${SB}/rest/v1/product_pages?product_id=in.(${ids.slice(i, i + 200).join(',')})&select=${COLS}`, { headers: { apikey: SK, Authorization: `Bearer ${SK}` } });
  if (!r.ok) stop(`조회 실패 HTTP ${r.status} — 어제 파일 유지`);
  for (const x of await r.json()) byId.set(String(x.product_id), x);
}

const pages = [], links = {}, gone = [];
let unknown = 0;   // 빠졌는데 "공개가 내려감"이 확인되지 않은 짝(행이 안 왔거나 가격이 빔)
for (const [ia, ib] of pairs) {
  const a = byId.get(ia), b = byId.get(ib);
  if (!a?.published || !a.price || !b?.published || !b.price) {
    if (a?.published !== false && b?.published !== false) unknown++;
    gone.push({ href: vsPath({ product_id: ia }, { product_id: ib }), paths: [a?.cat_path, b?.cat_path] });
    continue;
  }
  const href = vsPath(a, b);
  pages.push({ href, html: renderVs(a, b), lastmod: [a.checkedAt, b.checkedAt].sort().pop() });
  links[a.cat_path] = { href, title: names(a, b).join(' vs ') };
}
let tree = {}, prev = 0;
try { tree = JSON.parse(fs.readFileSync(path.join(PUB, '_data/cats.json'), 'utf8')).tree || {}; } catch { /* 분류 목록이 없으면 302 없이 404 */ }
try { prev = Math.max(0, cleanVs(PUB, { dry: true }).dirs - 1); } catch (e) { stop(e.message); }   // 직전에 만든 쪽 수(짝 폴더 수, vs 폴더 자신은 뺌)
const redirects = redirectLines(gone, tree);
console.log(`[build_vs] 짝 ${pairs.length} · 만든 쪽 ${pages.length}(직전 ${prev}) · 뺀 짝 ${gone.length}(확인 못 함 ${unknown}, 분류로 302 ${redirects.length})${DRY ? ' (dry: 쓰지 않음)' : ''}`);
const keep = keepReason({ made: pages.length, unknown, prev: prev || pairs.length });
if (keep) stop(`${keep} — 어제 파일 유지`);
if (DRY) process.exit(0);

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((p) => `<url><loc>${SITE.origin}${p.href}</loc><lastmod>${p.lastmod}</lastmod></url>`).join('')}</urlset>`;
try { writeVs(PUB, { pages, notFound: renderVs404(), sitemap, links, redirects }); } catch (e) { stop(e.message); }
