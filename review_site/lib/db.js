// Supabase REST 읽기 + Cloudflare 엣지 캐시 헬퍼 (review.shopping-log.com Pages Functions 공용)
//   env: SUPABASE_URL, SUPABASE_SERVICE_KEY (Pages 프로젝트 시크릿)

export async function sb(env, pathAndQuery, { count = false } = {}) {
  const headers = { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}` };
  if (count) headers.Prefer = 'count=exact';
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${pathAndQuery}`, { headers });
  if (!r.ok) throw new Error(`supabase ${r.status}`);
  const rows = await r.json();
  if (!count) return rows;
  const total = Number((r.headers.get('content-range') || '').split('/')[1]) || 0;
  return { rows, total };
}

// 12/13 REV-07(PM 결재 B): 비공개 행도 같은 조회 1번으로 읽는다 — 본사이트 글로 옮긴 상품(data.moved)은 301,
//   판매 종료 상품(data.ended)은 "판매 종료" 200 으로 그리려면 행이 필요하다. 공개 여부 판단은 functions/p/[id].js.
//   목록·사이트맵·순위·검색·/go/ 는 각자 published=eq.true 로 걸러 비공개 행이 섞이지 않는다.
export async function getPage(env, id) {
  const rows = await sb(env, `product_pages?product_id=eq.${encodeURIComponent(id)}&select=product_id,name,score,review_count,cat_path,data,built_at,published&limit=1`);
  return rows[0] || null;
}

export const CARD_COLS = 'product_id,name,score,review_count,price:data->price,rating:data->rating,img:data->imgs->0,label:data->label,discount:data->discount,pro:data->fit->0,con:data->checks->0';
export const ROW_COLS = 'product_id,name,score,review_count,discount:data->discount';

// 분류 트리·개수 (빌드 때 정적 파일로 생성)
let catsMemo = null;
export async function getCats(context) {
  if (catsMemo) return catsMemo;
  const r = await context.env.ASSETS.fetch(new URL('/_data/cats.json', context.request.url));
  catsMemo = r.ok ? await r.json() : { total: 0, tree: {} };
  return catsMemo;
}

// 세부 분류 → 비교 페이지 링크 (scripts/build_vs.mjs 가 만드는 정적 파일, OPT-13). 파일이 없거나 깨져도 분류 화면은 그대로 나온다.
let vsMemo = null;
export async function getVs(context) {
  if (vsMemo) return vsMemo;
  try {
    const r = await context.env.ASSETS.fetch(new URL('/_data/vs.json', context.request.url));
    vsMemo = r.ok ? await r.json() : {};
  } catch { vsMemo = {}; }
  return vsMemo;
}

// 가격 확인일과 그날 확인되지 않은 상품 번호 (scripts/price_check.mjs 가 만드는 정적 파일, REV-15a). 없거나 깨졌으면 날짜 없이 나온다.
let checkMemo = null;
export async function getPriceCheck(context) {
  if (checkMemo) return checkMemo;
  try {
    const { date, no } = await (await context.env.ASSETS.fetch(new URL('/_data/price_check.json', context.request.url))).json();
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Array.isArray(no)) checkMemo = { date, no: new Set(no) };
  } catch { /* 날짜 없이 */ }
  return checkMemo || { date: '', no: new Set() };
}

// GET HTML 응답을 엣지 캐시에 하루 둔다 (데이터는 하루 1회 재생성). ?nocache=1 은 우회.
// 화면 코드를 바꾸면 CACHE_VER 를 올린다 — 엣지 캐시는 배포로 비워지지 않는다(키가 바뀌어야 새로 그림).
const CACHE_VER = '2026123001';

export async function cached(context, render) {
  const url = new URL(context.request.url);
  const key = new URL(url);
  key.searchParams.set('__v', CACHE_VER);
  const request = new Request(key.toString(), { method: 'GET' });
  const cache = caches.default;
  const bypass = url.searchParams.has('nocache');
  if (!bypass) {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  let res;
  try {
    res = await render();
  } catch (e) {
    return new Response('일시적인 오류입니다. 잠시 후 다시 시도해 주세요.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '120' } });
  }
  // 12/13 REV-07: 캐시 헤더를 단 301(본사이트 글로 옮긴 상품)도 하루 둔다 — 옮긴 주소 요청마다 DB 를 읽지 않게.
  const keep = res.status === 200 || (res.status === 301 && res.headers.has('Cache-Control'));
  if (keep && !bypass) context.waitUntil(cache.put(request, res.clone()));
  return res;
}
