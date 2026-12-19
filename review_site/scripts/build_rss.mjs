// review.shopping-log.com 정적 RSS (OPT-26, 2026-12-18, TASK-038).
//   왜: 네이버 서치어드바이저 8곳 중 review 만 RSS 미등록·/rss.xml 404 였다(TASK-037). 색인 708(11/8) → 20(12/16).
//       새·갱신 상품 페이지를 네이버가 찾는 길을 하나 더 만든다.
//   무엇을: 공개 상품 페이지(product_pages.published) 최신 built_at 순 + /vs/ 비교 페이지(public/_data/vs.json)를 합쳐
//       최신 150건 RSS 2.0 을 public/rss.xml 에 쓴다. 정적 파일이라 Cloudflare 함수를 부르지 않는다(_routes.json exclude).
//   글을 지어내지 않는다: 제목은 상품 페이지 <title> 규칙, 설명은 DB 숫자(분류·평점 점수·리뷰 수)만.
//
//   node --env-file=<SUPABASE_URL·SUPABASE_SERVICE_KEY 있는 .env> review_site/scripts/build_rss.mjs [--dry] [--limit 150]
//     --dry : DB 를 읽고 건수·예시만 출력, 파일을 쓰지 않는다.
//   DB 조회 1회(GET, 읽기 전용). 실패하면 어제 rss.xml 을 그대로 두고 종료 코드 1.
//   일일 배치 연결: review_site_daily.bat 의 build_vs.mjs 줄 바로 다음(배포 전)에 한 줄 — 보고서 참고. 이 커밋은 배치를 고치지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, fmtN } from '../lib/render.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.resolve(HERE, '../public');
export const MAX_ITEMS = 150;

/** XML 본문·속성 공통 이스케이프 (& < > " ') */
export const xmlEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
// XML 1.0 에서 허용되지 않는 제어 문자 제거(상품명에 가끔 섞인다)
const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');

/** product_pages 행 → RSS 항목. 제목은 functions/p/[id].js 의 <title> 규칙과 같다(사이트명 제외). */
export function itemFromRow(row) {
  const reviews = Number(row.review_count || 0);
  const title = `${row.name} 후기·장단점${reviews ? ` — 리뷰 ${reviews >= 99999 ? '10만+' : fmtN(reviews)}개 분석` : ''}`;
  const cat = String(row.cat_path || '').split('>').filter(Boolean).join(' > ');
  const parts = [cat && `분류: ${cat}`, row.score != null && `구매 점수 ${row.score}점`, reviews && `판매처 리뷰 ${fmtN(reviews)}개`].filter(Boolean);
  return { title, link: `${SITE.origin}/p/${row.product_id}/`, date: row.built_at, description: parts.join(' · ') };
}

/** vs.json({분류: {href,title}}) + vs/sitemap.xml 의 lastmod → 비교 페이지 항목 */
export function itemsFromVs(vsJson, lastmodByLoc = {}, fallbackDate) {
  return Object.values(vsJson || {}).filter((v) => v && v.href && v.title).map((v) => {
    const link = `${SITE.origin}${v.href}`;
    return { title: `${v.title} 비교`, link, date: lastmodByLoc[link] || fallbackDate, description: `${v.title} — 평점·리뷰 수·가격을 같은 기준으로 비교한 페이지` };
  });
}

export const lastmodMap = (sitemapXml) => Object.fromEntries([...String(sitemapXml || '').matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].map((m) => [m[1], m[2]]));

const toTime = (d) => { const t = Date.parse(d); return Number.isNaN(t) ? 0 : t; };

/** 최신순 정렬 · 주소 중복 제거 · 상한 */
export function pickItems(items, limit = MAX_ITEMS) {
  const seen = new Set();
  return [...items].sort((a, b) => toTime(b.date) - toTime(a.date)).filter((x) => (seen.has(x.link) ? false : seen.add(x.link))).slice(0, Math.max(0, limit));
}

/** RSS 2.0 문서 */
export function buildRss(items, { now = new Date(), limit = MAX_ITEMS } = {}) {
  const list = pickItems(items, limit);
  const rfc = (d) => new Date(toTime(d) || now.getTime()).toUTCString();
  const body = list.map((x) => `<item><title>${xmlEsc(clean(x.title))}</title><link>${xmlEsc(x.link)}</link><guid isPermaLink="true">${xmlEsc(x.link)}</guid><pubDate>${rfc(x.date)}</pubDate>${x.description ? `<description>${xmlEsc(clean(x.description))}</description>` : ''}</item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${xmlEsc(SITE.name)}</title>
<link>${SITE.origin}/</link>
<description>${xmlEsc(SITE.desc)}</description>
<language>ko</language>
<lastBuildDate>${now.toUTCString()}</lastBuildDate>
<atom:link href="${SITE.origin}/rss.xml" rel="self" type="application/rss+xml"/>
${body}
</channel>
</rss>
`;
}

/** DB 에서 최신 공개 상품 limit 행 (GET 1회) */
export async function fetchRows({ env, limit = MAX_ITEMS, fetchFn = fetch }) {
  const u = `${env.SUPABASE_URL}/rest/v1/product_pages?published=eq.true&select=product_id,name,cat_path,score,review_count,built_at&order=built_at.desc&limit=${limit}`;
  const r = await fetchFn(u, { headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}` } });
  if (!r.ok) throw new Error(`product_pages 조회 실패 HTTP ${r.status}`);
  return r.json();
}

const readOr = (f, d) => { try { return fs.readFileSync(f, 'utf8'); } catch { return d; } };

/** 종료 코드를 돌려준다. write 는 시험에서 바꿔 끼운다. */
export async function run({ argv = [], env = process.env, pub = PUB, fetchFn = fetch, log = console.log, write = (f, s) => fs.writeFileSync(f, s), now = new Date() } = {}) {
  const dry = argv.includes('--dry');
  const li = argv.indexOf('--limit');
  const limit = li >= 0 ? Math.max(1, Math.min(MAX_ITEMS, Number(argv[li + 1]) || MAX_ITEMS)) : MAX_ITEMS;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) { log('[build_rss] SUPABASE_URL·SUPABASE_SERVICE_KEY 없음 — 어제 파일 유지'); return 1; }
  let rows;
  try { rows = await fetchRows({ env, limit, fetchFn }); } catch (e) { log(`[build_rss] ${e.message} — 어제 파일 유지`); return 1; }
  let vs = {};
  try { vs = JSON.parse(readOr(path.join(pub, '_data/vs.json'), '{}')); } catch { vs = {}; }
  const items = [...rows.map(itemFromRow), ...itemsFromVs(vs, lastmodMap(readOr(path.join(pub, 'vs/sitemap.xml'), '')), now.toISOString().slice(0, 10))];
  const xml = buildRss(items, { now, limit });
  const n = (xml.match(/<item>/g) || []).length;
  log(`[build_rss] 상품 ${rows.length} · 비교 ${Object.keys(vs).length} → 항목 ${n}${dry ? ' (dry: 쓰지 않음)' : ''}`);
  if (dry) { log(pickItems(items, limit).slice(0, 3).map((x) => `  ${x.date} ${x.link}`).join('\n')); return 0; }
  if (!n) { log('[build_rss] 항목 0 — 어제 파일 유지'); return 1; }
  write(path.join(pub, 'rss.xml'), xml);
  return 0;
}

const real = (p) => fs.realpathSync(p).toLowerCase();
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  process.exitCode = await run({ argv: process.argv.slice(2) });
}
