// review.shopping-log.com 상품 데이터 페이지 생성기 (2026-10-21).
//   판매중(products.status='ON') 상품 → product_pages 한 행씩. 페이지 HTML 은 Pages Function 이 이 행으로 그린다.
//   글을 지어내지 않는다: 가격·평점·리뷰 수·리뷰 속성 비율·스펙·같은 분류 가격 위치만으로 문장을 만든다.
//   블로그 글(web_doc src/content/blog)이 이미 있는 상품은 만들지 않는다 — 같은 상품 문서 두 개는 8/17 재발행 붕괴와 같은 중복.
//
//   node --env-file=<SUPABASE_URL·SUPABASE_SERVICE_KEY 있는 .env> review_site/scripts/build_product_pages.mjs [--publish-wave N] [--dry]
//     --publish-wave N : wave <= N 인 행을 published=true (기본 1). 물결 1=리뷰 1,000+, 2=100~999, 3=나머지.
//     --dry            : DB 쓰지 않고 집계만.
//   끝나면 review_site/public/_data/cats.json(분류 트리·개수)을 쓴다 → 배포해야 홈·분류 화면에 반영.
//
// 2026-12-12 REV-06 (운영 회사 dev, PM B 결재): 가격 이력 쌓기 — src/data/price_history.json 에 오늘 관측을 덧붙인다.
//   왜: "기간 최저가·가격 변동"을 글에 쓰려면 날짜별 가격이 있어야 하는데 DB 는 현재 값만 갖고 이력 테이블이 없다.
//   무엇을: 판매중 상품의 DB 가격이 직전 기록과 달라졌을 때만 점을 만든다(처음 보는 상품은 기준점 하나).
//           가격이 같은 날은 점을 만들지 않는다 — updated_at 은 가격을 읽지 않은 수정에도 옮겨져 확인의 증거가 아니다.
//           글 머리말 priceReadAt + priceReadPrice 짝(가격 갱신 도구가 상품 페이지를 직접 읽은 날과 그때 읽은 가격)은
//           가격이 같아도 "마지막 확인" 점으로 남긴다. productPrice 는 DB 동기화로도 바뀌므로 이 점의 가격으로 쓰지 않는다.
//   화면에는 아직 쓰지 않는다(어디서도 import 하지 않음 → 사이트 빌드에 영향 없음). --dry 는 이력 파일을 쓰지 않는다.
//   이력 단계가 실패해도 리뷰 사이트 갱신은 계속한다. 규칙·파일 모양은 scripts/lib/price_history.mjs. 되돌리기: revert PR(파일은 남겨도 무해).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isProductPhoto } from '../../scripts/lib/product_photo.mjs';
import { isNaverLink } from '../lib/affiliate.js';
import { loadHistory, appendToday, saveHistory, kstToday, readPairFromHead } from '../../scripts/lib/price_history.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(HERE, '..');
const BLOG_DIR = path.resolve(SITE_DIR, '../src/content/blog');
const SB = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_KEY;
const argv = process.argv.slice(2);
const DRY = argv.includes('--dry');
const FACTS_ONLY = argv.includes('--facts-only');   // 본사이트 글 사실값(product_facts.json)만 쓰고 DB 는 건드리지 않는다
const PUBLISH_WAVE = Number(argv[argv.indexOf('--publish-wave') + 1]) || 1;
if (!SB || !KEY) { console.error('SUPABASE_URL / SUPABASE_SERVICE_KEY 필요'); process.exit(1); }
// 12/29 CON-23: 이름과 상세가 서로 다른 상품인 DB 행(목록·이유는 src/data/mixed_products.json). 페이지·글 사실값·분류 가격 통계에서 뺀다.
//   상품 자체는 판매 중이라 retire() 의 '판매 종료' 표시는 붙지 않는다(404). 목록을 못 읽으면 예전처럼 그대로 진행한다(매일 갱신이 먼저).
export function mixedProductIds(file = path.resolve(SITE_DIR, '../src/data/mixed_products.json')) {
  try { return new Set(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).ids)); }
  catch (e) { console.error(`뒤섞인 상품 목록을 읽지 못함: ${e.message}`); return new Set(); }
}
const MIXED = mixedProductIds();

const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function fetchAllProducts() {
  const cols = 'product_id,name,store,brand,features,price_numeric,original_price,category,rating,review_count,images,detail_spec,affiliate_link,updated_at';
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${SB}/rest/v1/products?select=${cols}&status=eq.ON&affiliate_link=not.is.null&order=product_id`, {
      headers: { ...H, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' },
    });
    if (!r.ok) throw new Error(`products ${r.status} ${await r.text()}`);
    const rows = await r.json();
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  // 12/16 REV-FUNNEL(PM 승인): 네이버 링크가 아닌 상품(toss_* 124개)은 /p/ 가 404, /go/ 가 홈이라 페이지를 만들지 않는다.
  //   이미 만든 행은 아래 retire() 가 비공개로 돌린다. products 테이블은 그대로 둔다.
  const ok = out.filter((p) => isNaverLink(p.affiliate_link));
  if (ok.length < out.length) console.log(`네이버 링크가 아니라 제외 ${out.length - ok.length}`);
  return ok;
}

// 12/13 REV-07(PM 결재 B): 글이 있는 상품 번호 → 그 글 주소. 리뷰에서 빠진 상품의 /p/ 를 404 대신 글로 301 보내는 데 쓴다.
//   글이 어느 호스트에 실리는지는 src/lib/site.ts 의 SUB_SITES·ownerOf 와 같은 규칙이다(.ts 라 못 불러와 복제 — 바꾸면 둘 다).
//   한 상품에 글이 여럿이면(935개) 정리 대상(noindex)·판매 종료 표시가 아닌 글 → 최신 글 순으로 하나.
const SUB_HOSTS = [
  { tops: ['디지털/가전'], host: 'digital.shopping-log.com' },
  { tops: ['식품'], host: 'food.shopping-log.com' },
  { tops: ['화장품/미용', '패션의류', '패션잡화'], since: '2026-11-09', host: 'style.shopping-log.com' },
  { tops: ['출산/육아', '여가/생활편의'], since: '2026-11-09', host: 'family.shopping-log.com' },
  { tops: ['스포츠/레저', '가구/인테리어'], since: '2026-11-09', host: 'life.shopping-log.com' },
];
export function postUrl(slug, category, pubDate) {
  const top = String(category || '').split('>')[0].trim();
  const sub = SUB_HOSTS.find((s) => s.tops.includes(top) && (!s.since || String(pubDate || '') >= s.since));
  return `https://${sub ? sub.host : 'shopping-log.com'}/blog/${slug}/`;
}
export function blogProductIds() {
  let pruned = new Set();
  try { pruned = new Set(JSON.parse(fs.readFileSync(path.resolve(SITE_DIR, '../src/data/pruned_posts.json'), 'utf8')).ids); } catch { /* 없으면 순위만 덜 정확 */ }
  const best = new Map();   // productId → { url, key }
  for (const f of fs.readdirSync(BLOG_DIR)) {
    if (!/\.mdx?$/.test(f)) continue;
    const head = fs.readFileSync(path.join(BLOG_DIR, f), 'utf8').slice(0, 3000);
    const m = head.match(/^productId:\s*"?(\d+)"?/m);
    if (!m) continue;
    const slug = f.replace(/\.mdx?$/, '');
    const pick = (k) => head.match(new RegExp(`^${k}:\\s*"?([^"\\n]+)"?`, 'm'))?.[1]?.trim() || '';
    const day = pick('pubDate').slice(0, 10);
    const key = `${pruned.has(slug) ? 0 : 1}${pick('saleStatus') === 'discontinued' ? 0 : 1}${day}`;
    const cur = best.get(m[1]);
    if (!cur || key > cur.key) best.set(m[1], { url: postUrl(slug, pick('category'), day), key });
  }
  return new Map([...best].map(([id, v]) => [id, v.url]));
}

// REV-06: 글 머리말의 "직접 읽은 날 + 그때 읽은 가격" 짝. 짝이 없는 글은 내지 않는다(productPrice 로 대신하지 않는다).
function blogPriceReads() {
  const out = [];
  for (const f of fs.readdirSync(BLOG_DIR)) {
    const r = readPairFromHead(fs.readFileSync(path.join(BLOG_DIR, f), 'utf8').slice(0, 3000));
    if (r) out.push(r);
  }
  return out;
}

// REV-06: 오늘 관측을 가격 이력에 덧붙인다. 실패해도 던지지 않는다(리뷰 사이트 갱신이 먼저).
function appendPriceHistory(products) {
  try {
    const file = path.resolve(SITE_DIR, '../src/data/price_history.json');
    const history = loadHistory(file);
    const rows = [];
    for (const p of products) {
      const price = num(p.price_numeric);
      if (price) rows.push({ id: String(p.product_id), price });
    }
    const stat = appendToday(history, { today: kstToday(), products: rows, reads: blogPriceReads() });
    const line = `가격 이력: 새 상품 기준점 ${stat.base} · 가격 바뀜 ${stat.change} · 직접 확인(가격 같음) ${stat.confirm}${stat.readConflict ? ` · 같은 날 읽은 값이 달라 버림 ${stat.readConflict}` : ''}`;
    if (DRY) { console.log(`${line} — DRY, 파일 쓰지 않음`); return; }
    const w = saveHistory(file, history);
    console.log(`${line} → 상품 ${w.products}개, ${(w.bytes / 1024).toFixed(0)} KB`);
  } catch (e) {
    console.error(`⚠️ 가격 이력 덧붙이기 실패(계속 진행): ${e.message}`);
  }
}

// ── 정리 ────────────────────────────────────────────────
const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };

export function cleanName(name) {
  return String(name || '')
    .replace(/\[[^\]]{0,20}\]/g, ' ')          // [N배송] [공식] 같은 판매 태그
    .replace(/[★☆◆◇■□●○▶▷♥♡✔✅]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,/+-]+|[\s,/+-]+$/g, '')
    .trim();
}
// 제목용 짧은 이름: 쉼표 뒤 옵션(", 1개") 제거, 40자 이내 단어 경계
export function shortName(name) {
  let s = cleanName(name).replace(/,\s*\d+\s*(개|팩|박스|세트|입)\s*$/u, '').trim();
  if (s.length <= 40) return s;
  const cut = s.slice(0, 40);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 24)).trim();
}

// detail_spec: "키: 값" 스펙 줄 + "속성 :평가 NN%" 리뷰 속성 줄. 붙어버린 요약 줄("유통기한아주 넉넉해요포장…")은 버린다.
export function parseDetailSpec(text) {
  const spec = [], attrs = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const a = line.match(/^(.{1,12}?)\s*:\s*(.{1,20}?)\s+(\d{1,3})%$/u);
    if (a) {
      const pct = Number(a[3]);
      if (pct > 0 && pct <= 100 && !attrs.some((x) => x.label === a[1].trim())) attrs.push({ label: a[1].trim(), top: a[2].trim(), pct });
      continue;
    }
    const s = line.match(/^([^:]{1,20}):\s*(.{1,80})$/u);
    if (s && !/상세설명|상세페이지|참조|별도 표기/.test(s[2])) spec.push([s[1].trim(), s[2].trim()]);
  }
  return { spec: spec.slice(0, 12), attrs: attrs.slice(0, 6) };
}

// 11/22 CON-06(PM 결재 B): 판매처가 바로잡아 준 사양 — 출처 = 판매처(들꽃잠) 메일 11/22.
//   스펙 "원산지: 국산"은 제조지인데 카드에 "원산지 국산"으로 보여 팥 원료까지 국산으로 읽혔다.
//   이 상품들만 원산지·제조국 줄을 빼고 아래 줄을 맨 앞에 둔다. 상품을 늘릴 때도 판매처 확인이 있는 것만.
const SPEC_OVERRIDES = {
  '826130453525588': [['제조', '국내 제조(경기도 안산시 상록구), 팥 원료는 수입산']],
  '826130453529678': [['제조', '국내 제조(경기도 안산시 상록구), 팥 원료는 수입산']],
  '886916665387488': [['제조', '국내 제조(경기도 안산시 상록구), 팥 원료는 수입산']],
};
export function applySpecOverride(productId, spec) {
  const o = SPEC_OVERRIDES[String(productId)];
  if (!o) return spec;
  return [...o, ...spec.filter(([k]) => !/원산지|제조국|^제조$/.test(k))].slice(0, 12);
}

// 사진: 스토어 로고·배너(파일명에 로고/logo/banner, 240x40 같은 크기 표기)는 뺀다. 사진 대부분이 JPEG 라 JPEG 먼저.
export function cleanImages(list) {
  const ok = (Array.isArray(list) ? list : []).filter((u) => /^https:\/\/[a-z0-9.-]*pstatic\.net\//.test(u)).filter((u) => {
    let d = u; try { d = decodeURIComponent(u); } catch { /* EUC-KR 퍼센트 인코딩 */ }
    return !/로고|logo|banner|배너|_pc[_.(]|모바일|\/\d{2,4}x\d{2,4}\./i.test(d) && !/%B7%CE%B0%ED/i.test(u);
  });
  const base = (u) => (/\/dthumb\/|\?src=/.test(u) ? u : u.replace(/\?.*$/, ''));
  const uniq = [...new Map(ok.map((u) => [base(u), base(u)])).values()];
  // 10/21: 상품 사진 파일명({숫자8+}_{숫자}.jpg)이 있으면 그것만 — 앞쪽 12.jpg·M1.jpg 같은 판매처 배너가 대표 사진이 되던 문제(판매중 58%)
  const photos = uniq.filter(isProductPhoto);
  if (photos.length) return photos.slice(0, 6);
  return [...uniq.filter((u) => /\.jpe?g$/i.test(u)), ...uniq.filter((u) => !/\.jpe?g$/i.test(u))].slice(0, 6);
}

function pctRank(sorted, v) {
  // v 보다 싼 상품 비율 (0=가장 쌈, 1=가장 비쌈)
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
  return sorted.length > 1 ? lo / (sorted.length - 1) : 0.5;
}
const median = (s) => (s.length ? s[Math.floor(s.length / 2)] : null);
const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const fmtN = (n) => Number(n).toLocaleString('ko-KR');

// 구매 판단 점수 (100점) — 계산식은 페이지에 그대로 공개한다
export function scoreOf({ rating, reviews, pricePct, attrs }) {
  // 평점을 모르면(정수 평점 숨김 포함) 벌점 대신 중간값 24점(60%)
  const r = rating ? Math.max(0, Math.min(1, (rating - 3.5) / 1.5)) * 40 : 24;
  const v = Math.min(1, Math.log10((reviews || 0) + 1) / 4) * 25;
  const p = pricePct == null ? 10 : (1 - pricePct) * 20;
  const a = attrs.length ? (attrs.reduce((s, x) => s + x.pct, 0) / attrs.length / 100) * 15 : (rating ? (rating / 5) * 12 : 8);
  const parts = { rating: Math.round(r), reviews: Math.round(v), price: Math.round(p), attrs: Math.round(a) };
  return { total: Math.min(100, parts.rating + parts.reviews + parts.price + parts.attrs), parts };
}
export function verdictLabel(s) {
  if (s >= 85) return '구매 고려 추천';
  if (s >= 72) return '조건이 맞으면 추천';
  if (s >= 58) return '다른 상품과 비교 후 결정';
  return '신중히 검토';
}

const CHECKS = {
  '패션의류': ['사이즈표의 실측(가슴·총장)을 갖고 있는 옷과 비교', '소재 혼용률과 세탁 방법(손세탁·드라이 여부)', '교환·반품 배송비와 가능 기간'],
  '패션잡화': ['실측 크기와 무게', '소재(천연·합성)와 관리 방법', '교환·반품 조건'],
  '화장품/미용': ['내 피부 타입과 전성분(향료·알코올 등)', '용량과 사용기한(개봉 후 기간)', '용량 1ml·1g당 가격'],
  '식품': ['소비기한과 보관 방법(냉장·냉동·실온)', '원재료·원산지와 알레르기 성분', '1개·100g당 가격'],
  '디지털/가전': ['정격 전압·소비전력과 설치 공간', 'A/S 기간과 서비스 센터', '모델명·출시 연도(구형 재고 여부)'],
  '가구/인테리어': ['실측 크기와 놓을 자리의 치수', '조립 필요 여부와 배송 방식', '소재와 마감(원목·MDF 등)'],
  '출산/육아': ['사용 가능 연령·체중', 'KC 인증과 소재', '세척·소독 방법'],
  '스포츠/레저': ['사이즈·무게와 사용 환경', '소재와 내구성', '교환·반품 조건'],
  '생활/건강': ['용량·구성(낱개 수)', '사용 방법과 주의사항', '교체·재구매 주기'],
  '여가/생활편의': ['이용 조건과 유효기간', '취소·환불 규정', '추가 비용 여부'],
};
const DEFAULT_CHECKS = ['구성(수량·옵션)이 내가 찾는 것과 같은지', '배송 방식과 도착 예정일', '교환·반품 조건'];

function buildPage(p, ctx) {
  const name = cleanName(p.name);
  const sname = shortName(p.name);
  const cats = String(p.category || '').split('>').map((s) => s.trim()).filter(Boolean);
  const leaf = cats[cats.length - 1] || '기타';
  const catPath = cats.join('>');
  const price = num(p.price_numeric);
  const orig = num(p.original_price);
  const discount = price && orig && orig > price && orig < price * 5 ? Math.round((1 - price / orig) * 100) : null;
  // 정수 평점(5·4)은 판매처 기본값 의심이 커서(10/3 실측 88%) 숨긴다 — shopping-log 카드와 같은 규칙
  const rating = p.rating && !Number.isInteger(Number(p.rating)) ? Number(p.rating) : null;
  const reviews = p.review_count ? Number(p.review_count) : 0;
  const parsed = parseDetailSpec(p.detail_spec);
  const spec = applySpecOverride(p.product_id, parsed.spec);
  const { attrs } = parsed;
  const leafPrices = ctx.leafPrices.get(catPath) || [];
  const pricePct = price && leafPrices.length >= 5 ? pctRank(leafPrices, price) : null;
  const leafMedian = leafPrices.length >= 5 ? median(leafPrices) : null;
  const { total: score, parts } = scoreOf({ rating, reviews, pricePct, attrs });
  const brand = (p.brand || p.store || '').trim();

  const fit = [], unfit = [];
  if (pricePct != null && pricePct <= 0.33) fit.push(`가격을 먼저 보는 분 — 같은 ${leaf} ${fmtN(leafPrices.length)}개 중 싼 쪽 하위 ${Math.max(1, Math.round(pricePct * 100))}%`);
  if (rating >= 4.7 && reviews >= 300) fit.push(`검증된 상품을 원하는 분 — 리뷰 ${fmtN(reviews)}개에 평점 ${rating.toFixed(1)}`);
  for (const a of attrs) if (a.pct >= 70 && fit.length < 4) fit.push(`${a.label}을(를) 중요하게 보는 분 — 구매자 ${a.pct}%가 "${a.top}"`);
  if (discount >= 20 && fit.length < 4) fit.push(`할인 시점을 노리던 분 — 표시 정가 대비 ${discount}% 낮음`);
  if (!(rating >= 4.7) && reviews >= 1000 && fit.length < 4) fit.push(`많이 팔린 상품을 원하는 분 — 리뷰 ${fmtN(reviews)}개`);
  if (pricePct != null && pricePct > 0.33 && pricePct < 0.67 && fit.length < 4) fit.push(`가격과 평가의 균형을 보는 분 — 같은 ${leaf} 중 중간 가격대`);
  if (pricePct != null && pricePct >= 0.67) unfit.push(`가성비가 1순위인 분 — 같은 ${leaf} ${fmtN(leafPrices.length)}개 중 비싼 쪽 상위 ${Math.round((1 - pricePct) * 100) || 1}%`);
  if (reviews < 100) unfit.push(`후기가 많은 상품을 원하는 분 — 리뷰 ${fmtN(reviews)}개로 아직 적음`);
  if (rating && rating < 4.5) unfit.push(`평점을 중시하는 분 — ${rating.toFixed(1)}점이라 낮은 별점 후기를 먼저 확인`);
  for (const a of attrs) if (a.pct < 60 && unfit.length < 4) unfit.push(`${a.label}에 민감한 분 — "${a.top}" 응답이 ${a.pct}%로 평가가 갈림`);
  if (discount >= 50) unfit.push(`할인율만 보고 고르는 분 — ${discount}%는 표시 정가 기준이라 실제 시세와 다를 수 있음`);
  if (!unfit.length && pricePct != null && pricePct > 0.33) unfit.push(`최저가만 찾는 분 — 같은 분류에 더 싼 상품이 있음`);
  if (unfit.length < 2) unfit.push(`구성·옵션이 다른 제품을 찾는 분 — 아래 같은 분류 대안과 비교`);
  if (!fit.length) fit.push(`${leaf}을(를) 찾으면서 ${brand ? brand + ' 제품을' : '이 구성을'} 고려 중인 분`);

  const checks = [...(CHECKS[cats[0]] || DEFAULT_CHECKS)];
  if (price >= 100000) checks.push('10만 원 이상 — 교환·반품·A/S 조건을 결제 전에 확인');

  const pricePhrase = pricePct == null ? null
    : pricePct <= 0.33 ? `같은 분류에서 가격이 낮은 편` : pricePct >= 0.67 ? `같은 분류에서 가격이 높은 편` : `같은 분류에서 중간 가격대`;
  const summary = [
    `${brand && !sname.toLowerCase().startsWith(brand.toLowerCase()) ? brand + '의 ' : ''}${sname}.`,
    rating ? `리뷰 ${fmtN(reviews)}개 기준 평점 ${rating.toFixed(1)}점.` : null,
    pricePhrase ? `${pricePhrase}(${leaf} ${fmtN(leafPrices.length)}개 중앙값 ${won(leafMedian)}).` : null,
    attrs[0] ? `구매자 ${attrs[0].pct}%가 ${attrs[0].label} "${attrs[0].top}".` : null,
  ].filter(Boolean).join(' ');

  const faq = [];
  if (rating) faq.push({ q: `${sname} 후기 평점은 어떤가요?`, a: `판매처 기준 리뷰 ${fmtN(reviews)}개, 평점 ${rating.toFixed(1)}점입니다.${attrs.length ? ' 리뷰 항목별로는 ' + attrs.map((a) => `${a.label} "${a.top}" ${a.pct}%`).join(', ') + '입니다.' : ''}` });
  if (price && leafMedian) faq.push({ q: `${sname} 가격은 비싼 편인가요?`, a: `${won(price)}으로, 같은 ${leaf} ${fmtN(leafPrices.length)}개의 중앙값 ${won(leafMedian)} 대비 ${price <= leafMedian ? '낮거나 같은' : '높은'} 가격입니다. 가격은 판매처에서 수시로 바뀌니 구매 전 확인하세요.` });
  faq.push({ q: `사기 전에 무엇을 확인해야 하나요?`, a: checks.join(' / ') + '.' });

  const imgs = cleanImages(p.images);
  // 관련 검색어: 판매처 키워드(features) — 중복·영문 소문자 중복·브랜드 단독 제외, 12개
  const seenKw = new Set([brand.toLowerCase()]);
  const keywords = (Array.isArray(p.features) ? p.features : []).map((k) => String(k).trim())
    .filter((k) => k.length >= 2 && k.length <= 20 && !/협력사|공식|정품/.test(k) && !seenKw.has(k.toLowerCase()) && seenKw.add(k.toLowerCase())).slice(0, 12);
  return {
    product_id: String(p.product_id),
    cat1: cats[0] || '기타',
    cat_path: catPath || '기타',
    name: sname,
    score,
    review_count: reviews,
    affiliate_link: p.affiliate_link,
    wave: reviews >= ctx.wave1Min ? 1 : reviews >= 100 ? 2 : 3,
    data: {
      fullName: name, brand, store: p.store || null, cats, leaf,
      price, orig: discount ? orig : null, discount, rating, reviews,
      pricePct: pricePct == null ? null : Math.round(pricePct * 100), leafN: leafPrices.length, leafMedian,
      score, parts, label: verdictLabel(score),
      keywords, summary, fit: fit.slice(0, 4), unfit: unfit.slice(0, 4), checks, spec, attrs, faq, imgs,
      checkedAt: (p.updated_at || '').slice(0, 10),
    },
  };
}

async function upsert(rows) {
  for (let i = 0; i < rows.length; i += 500) {
    const r = await fetch(`${SB}/rest/v1/product_pages?on_conflict=product_id`, {
      method: 'POST',
      headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.slice(i, i + 500)),
    });
    if (!r.ok) throw new Error(`upsert ${r.status} ${await r.text()}`);
    process.stdout.write(`\r  upsert ${Math.min(i + 500, rows.length)}/${rows.length}`);
  }
  process.stdout.write('\n');
}

const altOf = (c) => ({ id: c.product_id, name: c.name, price: c.data.price, rating: c.data.rating, reviews: c.review_count, score: c.score, img: c.data.imgs[0] || null });

// 12/13 REV-07(PM 결재 B): 이번 실행에서 빠진 상품 정리. 예전에는 published 만 false 로 바꿔 /p/ 주소가 404 가 됐다
//   (수집 요청한 2,527개 중 329개). 이제 비공개로 바꾸면서 data 안에 표시를 남기고, 함수(functions/p/[id].js)가 그것을 읽는다.
//     글이 있는 상품            → data.moved = 글 주소            → 301
//     판매중 목록에 없는 상품    → data.ended = 처음 확인한 날짜    → "판매 종료" 200, data.alts 는 지금 공개 중인 같은 분류 상품
//     판매중인데 뺀 상품(분류 태그 등) → 표시 없음                 → 404(예전과 같음)
//   칸을 늘리지 않으려고 data(JSON) 안에 넣는다. JSON 한 칸만 고치는 PATCH 가 없어 해당 행을 읽어 같은 upsert 로 다시 쓴다.
//   쓰는 행: 새로 빠진 행 + 표시가 달라진 행 + 대안이 판매 종료된 행만(배포 뒤 첫 실행만 밀린 비공개 행 전부).
const ROW_COLS = 'product_id,cat1,cat_path,name,score,review_count,affiliate_link,wave,data';
export async function retire(pages, products, blog, byCat) {
  const ids = new Set(pages.map((x) => x.product_id));
  const live = new Set(pages.filter((x) => x.published).map((x) => x.product_id));
  const on = new Set(products.map((p) => String(p.product_id)));
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
  const todo = new Map();
  const n = { moved: 0, ended: 0, plain: 0, fresh: 0 };
  for (const pub of [true, false]) {
    const sel = pub ? 'product_id,cat_path' : 'product_id,cat_path,moved:data->>moved,ended:data->>ended,alts:data->alts';
    for (let from = 0; ; from += 1000) {
      const r = await fetch(`${SB}/rest/v1/product_pages?select=${sel}&published=eq.${pub}&order=product_id`, { headers: { ...H, Range: `${from}-${from + 999}` } });
      if (!r.ok) throw new Error(`product_pages 읽기 ${r.status} ${await r.text()}`);
      const rows = await r.json();
      for (const x of rows) {
        const id = String(x.product_id);
        if (ids.has(id)) continue;
        const moved = blog.get(id) || null;
        const ended = !moved && !on.has(id) ? (x.ended || today) : null;
        let alts = null;
        if (ended) {
          const cur = Array.isArray(x.alts) ? x.alts : [];
          if (pub || !cur.length || cur.some((a) => !live.has(String(a.id)))) {
            const next = (byCat.get(x.cat_path) || []).filter((c) => c.published).slice(0, 4).map(altOf);
            if (pub || next.map((a) => a.id).join() !== cur.map((a) => a.id).join()) alts = next;
          }
        }
        if (!pub && (x.moved || null) === moved && (x.ended || null) === ended && !alts) continue;
        todo.set(id, { moved, ended, alts });
        if (pub || (x.moved || null) !== moved || (x.ended || null) !== ended) n[moved ? 'moved' : ended ? 'ended' : 'plain']++; else n.fresh++;
      }
      if (rows.length < 1000) break;
    }
  }
  console.log(`빠진 상품 정리 ${todo.size}행 — 글로 이동(301) ${n.moved} · 판매 종료(200) ${n.ended} · 표시 없음(404) ${n.plain} · 대안만 갱신 ${n.fresh}`);
  if (DRY || !todo.size) return;
  const list = [...todo.keys()];
  const out = [];
  for (let i = 0; i < list.length; i += 100) {
    const r = await fetch(`${SB}/rest/v1/product_pages?select=${ROW_COLS}&product_id=in.(${list.slice(i, i + 100).join(',')})`, { headers: H });
    if (!r.ok) throw new Error(`product_pages 읽기 ${r.status} ${await r.text()}`);
    for (const row of await r.json()) {
      const t = todo.get(String(row.product_id));
      const { moved: _m, ended: _e, ...data } = row.data || {};
      if (t.moved) data.moved = t.moved;
      if (t.ended) data.ended = t.ended;
      if (t.alts) data.alts = t.alts;
      out.push({ ...row, data, published: false });
    }
  }
  await upsert(out);
}

async function main() {
  const products = await fetchAllProducts();
  const blog = blogProductIds();
  console.log(`판매중+제휴링크 ${products.length} · 블로그 글 있는 상품 ${blog.size}`);

  // 물결 1 = 리뷰 수 상위 5,000개(계획 10/21). 문턱은 매 실행 다시 잰다.
  const rcs = products.filter((p) => !blog.has(String(p.product_id))).map((p) => Number(p.review_count) || 0).sort((a, b) => b - a);
  const wave1Min = Math.max(100, rcs[Math.min(4999, rcs.length - 1)] || 100);
  const leafPrices = new Map();
  for (const p of products) {
    const k = String(p.category || '').split('>').map((s) => s.trim()).filter(Boolean).join('>');
    const v = num(p.price_numeric);
    if (k && v && !MIXED.has(String(p.product_id))) (leafPrices.get(k) || leafPrices.set(k, []).get(k)).push(v);
  }
  for (const a of leafPrices.values()) a.sort((x, y) => x - y);

  // 10/21: 본사이트(shopping-log.com) 상품 글도 review101 형식 카드(구매 점수·판정·사도 되는 이유·추천/신중·키워드·할인)를 쓰도록
  //   블로그 글 상품의 같은 계산값을 src/data/product_facts.json 으로 낸다(사이트 빌드 CI 는 DB 키가 없어 파일로 전달).
  const facts = {};
  for (const p of products) {
    const id = String(p.product_id);
    if (!blog.has(id) || facts[id] || !p.name || MIXED.has(id)) continue;
    const d = buildPage(p, { leafPrices, wave1Min }).data;
    facts[id] = {
      score: d.score, label: d.label, parts: d.parts, price: d.price, orig: d.orig, discount: d.discount, rating: d.rating, reviews: d.reviews,
      leaf: d.leaf, leafN: d.leafN, leafMedian: d.leafMedian, pricePct: d.pricePct, store: d.store, brand: d.brand,
      fit: d.fit, unfit: d.unfit, checks: d.checks, attrs: d.attrs, keywords: d.keywords, spec: d.spec, checkedAt: d.checkedAt,
    };
  }
  const factsPath = path.resolve(SITE_DIR, '../src/data/product_facts.json');
  fs.writeFileSync(factsPath, JSON.stringify(facts));
  console.log(`본사이트 글 사실값 ${Object.keys(facts).length}개 → ${factsPath}`);
  // 12/21 OPT-33(TASK-057): 글 상품 중 DB 판매 종료(status=OFF) 번호 → src/data/off_products.json. 글 화면이 죽은 구매 버튼 대신 비교 가이드·판매 중 대안으로 보낸다(읽기만).
  const blogIds = [...blog.keys()], off = new Set();
  for (let i = 0; i < blogIds.length; i += 300) {
    const r = await fetch(`${SB}/rest/v1/products?select=product_id&status=eq.OFF&product_id=in.(${blogIds.slice(i, i + 300).join(',')})`, { headers: H });
    if (!r.ok) throw new Error(`products OFF ${r.status} ${await r.text()}`);
    for (const x of await r.json()) off.add(String(x.product_id));
  }
  fs.writeFileSync(path.resolve(SITE_DIR, '../src/data/off_products.json'), JSON.stringify([...off].sort()));
  console.log(`글 상품 판매 종료 ${off.size}개 → src/data/off_products.json`);
  appendPriceHistory(products);
  if (FACTS_ONLY) return;

  const seen = new Set();
  const pages = [];
  for (const p of products) {
    const id = String(p.product_id);
    // 분류가 내부 태그(예: 추천(MIN_PRICE_30D))인 상품은 분류·대안이 엉터리라 뺀다
    if (blog.has(id) || seen.has(id) || !p.name || MIXED.has(id) || /^[^>]*\(/.test(p.category || '')) continue;
    seen.add(id);
    pages.push(buildPage(p, { leafPrices, wave1Min }));
  }

  // 대안: 같은 세부 분류에서 점수 높은 순, 같은 물결 이하(공개 범위 안), 브랜드 겹침 최소
  const byCat = new Map();
  for (const pg of pages) (byCat.get(pg.cat_path) || byCat.set(pg.cat_path, []).get(pg.cat_path)).push(pg);
  for (const list of byCat.values()) list.sort((a, b) => b.score - a.score || b.review_count - a.review_count);
  for (const pg of pages) {
    const alts = [];
    const brands = new Set([pg.data.brand]);
    for (const c of byCat.get(pg.cat_path) || []) {
      if (alts.length >= 4) break;
      if (c === pg || c.wave > Math.max(pg.wave, PUBLISH_WAVE)) continue;
      if (brands.has(c.data.brand) && alts.length < 2) continue;
      brands.add(c.data.brand);
      alts.push(altOf(c));
    }
    pg.data.alts = alts;
    pg.published = pg.wave <= PUBLISH_WAVE;
  }
  // GROW-03(REV-15b): 같은 품목 비교 가이드가 있으면 data.guide = { url, title, query, count } — 없으면 칸을 만들지 않는다(lib/guide_link.mjs, 읽기만)
  //   가이드 자료를 못 읽어도 상품 페이지 빌드는 멈추지 않는다(그날은 카드만 빠진다).
  try {
    const { buildGuideIndex, matchGuideForProduct } = await import('../lib/guide_link.mjs');
    const guideIdx = buildGuideIndex();
    for (const pg of pages) { const g = matchGuideForProduct({ product_id: pg.product_id, name: pg.data.fullName, cat_path: pg.cat_path }, guideIdx); if (g) pg.data.guide = g; }
    console.log(`비교 가이드 연결 ${pages.filter((x) => x.data.guide).length}/${pages.length} (살아 있는 가이드 ${guideIdx.size}편)`);
  } catch (e) { for (const pg of pages) delete pg.data.guide; console.log(`비교 가이드 연결 건너뜀: ${e.message}`); }

  const waves = [1, 2, 3].map((w) => pages.filter((x) => x.wave === w).length);
  console.log(`물결 1 문턱 리뷰 ${wave1Min}+`);
  console.log(`페이지 ${pages.length} · 물결 1/2/3 = ${waves.join('/')} · 공개(물결 ≤${PUBLISH_WAVE}) ${pages.filter((x) => x.published).length}`);

  // 분류 트리(공개분만) — 홈·분류 화면용 정적 데이터
  const tree = {};
  for (const pg of pages) {
    if (!pg.published) continue;
    let node = tree;
    for (const c of pg.data.cats) { node[c] ??= { n: 0, k: {} }; node[c].n++; node = node[c].k; }
  }
  const outDir = path.join(SITE_DIR, 'public/_data');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'cats.json'), JSON.stringify({ builtAt: new Date().toISOString(), total: pages.filter((x) => x.published).length, tree }));

  // --dry 는 빠진 상품 정리도 읽기만 하고 몇 행을 쓸지 센다(retire 안에서 쓰기 전에 멈춤)
  if (DRY) { console.log('DRY — DB 쓰지 않음'); console.log(JSON.stringify(pages.find((x) => x.wave === 1)?.data, null, 1).slice(0, 3000)); }
  else await upsert(pages);
  await retire(pages, products, blog, byCat);
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('build_product_pages.mjs')) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
