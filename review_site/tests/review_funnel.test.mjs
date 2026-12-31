// review 구매 경로 테스트 (REV-FUNNEL). 실행: node --test review_site/tests/review_funnel.test.mjs
//   가짜 fetch·캐시만 쓴다 — 네트워크·DB 접속, 클릭 기록 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isNaverLink } from '../lib/affiliate.js';
import { onRequestGet as go } from '../functions/go/[id].js';
import { onRequestGet as pGet, onRequestHead as pHead, withUtm } from '../functions/p/[id].js';

const ORIGIN = 'https://review.shopping-log.com';
const LINK = 'https://naver.me/abc123';
const POST = 'https://style.shopping-log.com/blog/misc-1-20261123/';
const env = { SUPABASE_URL: 'http://db', SUPABASE_SERVICE_KEY: 'sk' };
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Mobile Safari/604.1';

// replies: DB 조회 응답 차례대로. 'fail' 은 503, 배열은 행. 마지막 값은 계속 쓴다.
//   referer: 기본은 실제 브라우저처럼 그 상품 페이지. null 이면 헤더 없음(OPS-42 직통 호출).
async function call(handler, { path, id, replies, ua = PHONE, country = 'KR', method = 'GET', referer = `${ORIGIN}/p/${id}/` }) {
  const seen = { db: 0, queries: [], clicks: [] }, waits = [], store = new Map();
  const real = { fetch: globalThis.fetch, caches: globalThis.caches };
  globalThis.fetch = async (url, o = {}) => {
    if (o.method === 'POST') { seen.clicks.push(JSON.parse(o.body)); return new Response(null, { status: 201 }); }
    const r = replies[Math.min(seen.db++, replies.length - 1)];
    seen.queries.push(String(url));
    return r === 'fail' ? new Response('x', { status: 503 }) : Response.json(r);
  };
  globalThis.caches = { default: { match: async (q) => store.get(q.url)?.clone(), put: async (q, r) => { store.set(q.url, r); } } };
  try {
    const request = new Request(ORIGIN + path, { method, headers: { 'user-agent': ua, 'cf-ipcountry': country, ...(referer ? { referer } : {}) } });
    const res = await handler({ request, params: { id }, env, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return { res, seen, to: res.headers.get('location'), channel: seen.clicks[0]?.channel };
  } finally { Object.assign(globalThis, real); }
}
const goTo = (replies, o = {}) => call(go, { path: '/go/1/?pos=hero', id: '1', replies, ...o });
const row = (x) => [{ published: false, affiliate_link: LINK, moved: null, ended: null, ...x }];

const DATA = { cats: ['식품'], leaf: '식품', imgs: [], fit: [], unfit: [], checks: [], attrs: [], spec: [], faq: [], parts: {}, alts: [], summary: '요약', label: '추천', score: 80, reviews: 10, price: 1000, checkedAt: '2026-12-16' };
const page = (x = {}, data = {}) => [{ product_id: '1', name: '상품', published: false, data: { ...DATA, ...data }, ...x }];

test('네이버 제휴링크만 통과', () => {
  for (const ok of [LINK, 'https://smartstore.naver.com/x', 'https://naver.com/']) assert.equal(isNaverLink(ok), true, ok);
  for (const no of ['https://toss.im/_m/x', 'https://naver.me.evil.com/', 'https://evilnaver.com/', 'https://evil.com/?u=naver.me', 'javascript:naver.me', '', null]) assert.equal(isNaverLink(no), false, String(no));
});

test('/go/ 공개 상품 → 제휴링크', async () => {
  const r = await goTo([row({ published: true })]);
  assert.deepEqual([r.res.status, r.to, r.channel, r.seen.db], [302, LINK, 'review', 1]);
});

test('/go/ 글로 옮긴 상품 → 제휴링크', async () => {
  const r = await goTo([row({ moved: POST })]);
  assert.deepEqual([r.res.status, r.to, r.channel], [302, LINK, 'review']);
});

test('/go/ 판매 링크를 내린 상품 → 상품 페이지', async () => {
  const r = await goTo([row({ ended: '2026-12-16' })]);
  assert.deepEqual([r.res.status, r.to, r.channel], [302, `${ORIGIN}/p/1/`, 'review_blocked:ended']);
});

test('/go/ DB 오류는 한 번 더 읽고 성공하면 정상 이동', async () => {
  const r = await goTo(['fail', row({ published: true })]);
  assert.deepEqual([r.to, r.channel, r.seen.db], [LINK, 'review', 2]);
});

test('/go/ DB 오류가 이어지면 db_error 로 적고 상품 페이지', async () => {
  const r = await goTo(['fail']);
  assert.deepEqual([r.res.status, r.to, r.channel, r.seen.db], [302, `${ORIGIN}/p/1/`, 'review_blocked:db_error', 2]);
});

test('/go/ 없는 상품·표시 없는 비공개·허용 안 된 링크 → 홈', async () => {
  for (const rows of [[], row({}), row({ published: true, affiliate_link: 'https://toss.im/_m/x' }), row({ moved: POST, affiliate_link: 'https://evil.com/' })]) {
    const r = await goTo([rows]);
    assert.deepEqual([r.to, r.channel, r.seen.db], [`${ORIGIN}/`, 'review_blocked:bad_dest', 1]);
  }
});

test('/go/ 봇·해외 판정은 그대로', async () => {
  const bot = await goTo([row({ moved: POST })], { ua: 'curl/8.7.1' });
  assert.deepEqual([bot.to, bot.channel], [`${ORIGIN}/`, 'review_blocked:bot_ua']);
  const geo = await goTo([row({ moved: POST })], { country: 'US' });
  assert.deepEqual([geo.res.status, geo.channel], [200, 'review_blocked:geo']);
  assert.match(await geo.res.text(), /data-dest="https:\/\/naver\.me\/abc123"/);
});

// 12/31 OPS-42: Referer·s 가 모두 없는 직통 호출은 제휴링크로 302 하지 않고 버튼 화면
test('/go/ 출처 없는 직통 호출 → 버튼 화면·no_ref', async () => {
  const r = await call(go, { path: '/go/123/', id: '123', replies: [row({ published: true })], referer: null });
  assert.deepEqual([r.res.status, r.to, r.channel], [200, null, 'review_blocked:no_ref']);
  assert.equal(r.seen.clicks[0].referer, null);
  const html = await r.res.text();
  assert.match(html, /data-dest="https:\/\/naver\.me\/abc123"/);   // 목적지 주소 그대로
  assert.doesNotMatch(html, /href="https:\/\/naver\.me|해외에서/);  // 링크로 두지 않는다, 해외 문장 없음
  assert.match(r.res.headers.get('x-robots-tag'), /noindex/);
});

test('/go/ Referer 가 없어도 s 가 있으면 정상 이동', async () => {
  const r = await call(go, { path: '/go/123/?s=chatgpt', id: '123', replies: [row({ published: true })], referer: null });
  assert.deepEqual([r.res.status, r.to, r.channel, r.seen.clicks[0].referer], [302, LINK, 'review', '#s=chatgpt']);
});

test('/go/ s 가 없어도 Referer 가 있으면 정상 이동', async () => {
  const r = await call(go, { path: '/go/123/', id: '123', replies: [row({ published: true })], referer: `${ORIGIN}/p/123/` });
  assert.deepEqual([r.res.status, r.to, r.channel, r.seen.clicks[0].slug], [302, LINK, 'review', 'review:/p/123/']);
});

test('/go/ 출처가 없어도 앞선 판정(목적지·봇·해외)이 먼저', async () => {
  const want = [[[[]], {}, 302, 'review_blocked:bad_dest'], [[row({ ended: '2026-12-16' })], {}, 302, 'review_blocked:ended'],
    [[row({ published: true })], { ua: 'curl/8.7.1' }, 302, 'review_blocked:bot_ua'], [[row({ published: true })], { country: 'US' }, 200, 'review_blocked:geo']];
  for (const [replies, o, status, channel] of want) {
    const r = await call(go, { path: '/go/1/', id: '1', replies, referer: null, ...o });
    assert.deepEqual([r.res.status, r.channel], [status, channel]);
    if (channel.endsWith(':geo')) assert.match(await r.res.text(), /해외에서 접속하셨습니다/);
  }
});

test('utm 은 허용 키·허용 글자만 붙는다', () => {
  const f = (q) => withUtm(POST, new URLSearchParams(q));
  assert.equal(f('utm_source=chatgpt.com&utm_medium=ai&utm_campaign=a_b-1'), `${POST}?utm_source=chatgpt.com&utm_medium=ai&utm_campaign=a_b-1`);
  assert.equal(f('x=1&next=https://evil.com&utm_term=z'), POST);
  for (const bad of ['"><script>', 'a b', 'https://evil.com', 'a\r\nSet-Cookie:x', 'a'.repeat(61), '한글']) assert.equal(f({ utm_source: bad }), POST, bad);
});

test('/p/ 글로 옮긴 상품 301 에 utm 이 남는다', async () => {
  const r = await call(pGet, { path: '/p/1/?utm_source=chatgpt.com&x=1', id: '1', replies: [page({}, { moved: POST })] });
  assert.deepEqual([r.res.status, r.to], [301, `${POST}?utm_source=chatgpt.com`]);
  assert.match(r.res.headers.get('cache-control'), /s-maxage/);
  const plain = await call(pGet, { path: '/p/1/', id: '1', replies: [page({}, { moved: POST })] });
  assert.equal(plain.to, POST);
});

test('/p/ 끝 빗금을 붙이는 301 도 utm 이 남는다', async () => {
  const r = await call(pGet, { path: '/p/1?utm_source=chatgpt.com', id: '1', replies: [[]] });
  assert.deepEqual([r.res.status, r.to], [301, `${ORIGIN}/p/1/?utm_source=chatgpt.com`]);
});

test('HEAD /p/ 는 GET 과 상태·헤더가 같고 본문이 없다', async () => {
  for (const [want, rows] of [[200, page({ published: true })], [200, page({}, { ended: '2026-12-16' })], [301, page({}, { moved: POST })], [404, []]]) {
    const o = { path: '/p/1/', id: '1', replies: [rows] };
    const g = await call(pGet, o), h = await call(pHead, { ...o, method: 'HEAD' });
    assert.deepEqual([g.res.status, h.res.status], [want, want]);
    assert.deepEqual([...h.res.headers], [...g.res.headers]);
    assert.equal(h.res.body, null);
  }
});
