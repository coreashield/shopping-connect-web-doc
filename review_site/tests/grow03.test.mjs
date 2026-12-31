// GROW-03 (TASK-087) 테스트. 실행: node --test review_site/tests/grow03.test.mjs
//   가짜 fetch·캐시·임시 폴더만 쓴다 — 네트워크·DB·git 접속 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildGuideIndex, matchGuideForProduct, guideUrl } from '../lib/guide_link.mjs';
import { ALLOWED_GUIDE_RE, safeGuide, guideCard, briefLines, aiBrief } from '../lib/guide_card.js';
import { onRequestGet as pGet } from '../functions/p/[id].js';
import { normalize, selectUrls, run, MAX_TOTAL } from '../scripts/indexnow_review_top.mjs';

// ── 가이드 인덱스·매칭 ──────────────────────────────────────────
const md = (o) => `---\ntitle: "${o.title}"\npubDate: "${o.pubDate || '2026-12-01'}"\ncategory: "${o.category}"\nquery: "${o.query}"\npicks:\n  - productId: "999"\nproducts:\n${o.products.map((p) => `  - productId: "${p}"\n    name: "x"`).join('\n')}\nfaq:\n  - q: "x"\n---\n본문`;
const GUIDES = {
  'sports-캠핑-텐트-20261201': { title: '텐트 7종 비교', category: '스포츠/레저>캠핑>텐트', query: '텐트', products: ['11', '12', '13'] },
  'Sports-캠핑-텐트-경량텐트-20261202': { title: '경량텐트 5종 비교', category: '스포츠/레저>캠핑>텐트', query: '경량텐트', products: ['21', '22', '23'] },
  'sports-캠핑-20261203': { title: '캠핑용품 비교', category: '스포츠/레저>캠핑', query: '캠핑', products: ['31', '32', '33'] },
  'digital-제외-20261204': { title: '제외된 가이드', category: '디지털/가전>음향가전>이어폰', query: '이어폰', products: ['41', '42', '43'] },
  'food-죽은-20261205': { title: '판매 종료 가이드', category: '식품>김치>열무김치', query: '열무김치', products: ['51', '52', '53'] },
  'digital-기타-20261206': { title: '스마트태그 비교', category: '디지털/가전>휴대폰액세서리>기타휴대폰액세서리', query: '기타휴대폰액세서리', products: ['61', '62', '63'] },
  'old-바지-20261001': { title: '여성 바지 비교', pubDate: '2026-10-01', category: '패션의류>여성의류>바지', query: '바지', products: ['71', '72', '73'] },
};
const PRICES = Object.fromEntries(['11', '12', '13', '21', '22', '23', '31', '32', '33', '41', '42', '43', '51', '61', '62', '63', '71', '72', '73'].map((p) => [p, { status: 'ON' }]));
PRICES['52'] = { status: 'OFF' };   // 53 은 자료 없음 → 판매 중으로 세지 않는다
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grow03-'));
for (const [k, v] of Object.entries(GUIDES)) fs.writeFileSync(path.join(dir, `${k}.md`), md(v));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const idx = buildGuideIndex(dir, PRICES, new Set(['digital-제외-20261204']));
const match = (product_id, name, cat_path) => matchGuideForProduct({ product_id, name, cat_path }, idx);

test('인덱스: 제외 목록·판매 중 3개 미만은 빠지고 주소는 허용 형식만', () => {
  assert.equal(idx.size, 5);
  assert.equal(idx.byProduct.has('41'), false);   // 제외 목록
  assert.equal(idx.byProduct.has('51'), false);   // 판매 중 1개뿐
  for (const g of idx.byProduct.values()) assert.match(g.url, ALLOWED_GUIDE_RE);
  assert.equal(idx.byProduct.get('21').url, 'https://life.shopping-log.com/guide/sports-캠핑-텐트-경량텐트-20261202/');   // 파일명 대문자 → 소문자
  assert.equal(guideUrl('a', '패션의류>여성의류>바지', '2026-10-01'), 'https://shopping-log.com/guide/a/');   // 분리 전 글은 본사이트
});

test('매칭 3단계와 반환 형태', () => {
  assert.deepEqual(match('12', '아무 이름', '다른>분류'), { url: 'https://life.shopping-log.com/guide/sports-캠핑-텐트-20261201/', title: '텐트 7종 비교', query: '텐트', count: 3 });
  assert.equal(match('900', '백패킹 경량텐트 2인용', '스포츠/레저>캠핑>텐트').query, '경량텐트');   // ② 낱말이 세부 검색어와 같음
  assert.equal(match('901', '백패킹 초경량텐트형 타프', '스포츠/레저>캠핑>텐트').query, '텐트');     // 낱말 일부만 겹치면 ② 아님 → ③
  assert.equal(match('902', '원터치 텐트', '스포츠/레저 > 캠핑 > 텐트').query, '텐트');              // ③ 분류 이름 그대로
  assert.equal(matchGuideForProduct({ product_id: '902', name: 'x', cat_path: '스포츠/레저>캠핑>텐트' }, idx, { withStep: true }).step, 3);
});

test('오매칭 차단: 상위 분류·다른 품목·제외·죽은 가이드·기타 분류', () => {
  assert.equal(match('903', '캠핑 의자', '스포츠/레저>캠핑>캠핑의자'), null);       // 한 단계 위(캠핑) 가이드로 보내지 않는다
  assert.equal(match('904', '경량텐트 모양 키링', '패션잡화>키링'), null);            // 분류가 다르면 낱말이 같아도 안 붙는다
  assert.equal(match('905', '낚시 텐트', '스포츠/레저>낚시>텐트'), null);             // 최하위 이름만 같은 다른 분류
  assert.equal(match('906', '무선 이어폰', '디지털/가전>음향가전>이어폰'), null);     // 제외 목록 가이드
  assert.equal(match('907', '열무김치 5kg', '식품>김치>열무김치'), null);             // 판매 중 3개 미만
  assert.equal(match('908', '폴드 힌지 커버', '디지털/가전>휴대폰액세서리>기타휴대폰액세서리'), null);
  assert.equal(match('61', '스마트태그', '디지털/가전>휴대폰액세서리>기타휴대폰액세서리').title, '스마트태그 비교');   // 가이드에 실린 상품은 연결
  assert.equal(match('909', '이름', ''), null);
});

test('주소 검사: guide.shopping-log.com·외부·http·경로 밖은 거부', () => {
  const ok = 'https://digital.shopping-log.com/guide/digital-x-20261201/';
  assert.equal(safeGuide({ url: ok, title: 't', query: 'q', count: 7 }).count, 7);
  assert.equal(safeGuide({ url: 'https://shopping-log.com/guide/가-1/', title: 't' }).count, 0);
  for (const bad of ['https://guide.shopping-log.com/guide/x/', 'http://shopping-log.com/guide/x/', 'https://evil.com/guide/x/', 'https://shopping-log.com.evil.com/guide/x/',
    'https://shopping-log.com/guide/x', 'https://shopping-log.com/blog/x/', 'https://shopping-log.com/guide/x/?a=1', 'https://shopping-log.com/guide/x/y/', 'https://shopping-log.com/guide/"><script>/',
    'javascript:alert(1)', '//shopping-log.com/guide/x/', 'https://review.shopping-log.com/guide/x/', '', null]) {
    assert.equal(safeGuide({ url: bad, title: 't' }), null, String(bad));
    assert.equal(guideCard({ url: bad, title: 't', query: 'q', count: 5 }), '', String(bad));
  }
  assert.equal(safeGuide({ url: ok, title: '' }), null);
  assert.equal(safeGuide('문자열'), null);
});

// ── 화면 ────────────────────────────────────────────────────────
const ORIGIN = 'https://review.shopping-log.com';
const GUIDE = { url: 'https://life.shopping-log.com/guide/sports-캠핑-텐트-20261201/', title: '텐트 7종 <b>비교</b>', query: '텐트 "원터치"', count: 7 };
const ALT = { id: '2', name: '대안', price: 2000, rating: 4.5, reviews: 30, score: 70, img: null };
const DATA = { cats: ['스포츠/레저', '캠핑', '텐트'], leaf: '텐트', imgs: [], fit: ['가격을 먼저 보는 분 — 같은 텐트 40개 중 싼 쪽 하위 12%'], unfit: ['설치가 번거로운 것이 싫은 분'], checks: ['크기'], attrs: [], spec: [], faq: [], parts: {}, alts: [ALT],
  summary: '요약', label: '추천', score: 80, reviews: 1234, rating: 4.7, price: 59000, pricePct: 12, leafN: 40, leafMedian: 80000, checkedAt: '2026-12-31' };
async function show(data, row = {}) {
  const real = { fetch: globalThis.fetch, caches: globalThis.caches };
  let db = 0;
  globalThis.fetch = async () => { db++; return Response.json([{ product_id: '1', name: '상품', published: true, data: { ...DATA, ...data }, ...row }]); };
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  try {
    const res = await pGet({ request: new Request(`${ORIGIN}/p/1/`), params: { id: '1' }, env: { SUPABASE_URL: 'http://db', SUPABASE_SERVICE_KEY: 'sk' }, waitUntil: () => {} });
    return { html: await res.text(), db, status: res.status };
  } finally { Object.assign(globalThis, real); }
}
const cut = (html, a, b) => html.slice(html.indexOf(a), html.indexOf(b));
const strip = (html) => html.replace(/<section class="kcard (?:guide-card|ai-brief)">[\s\S]*?<\/section>\n?/g, '');

test('가이드 카드: 비교표 바로 아래, 이스케이프, DB 조회는 그대로 1번', async () => {
  const { html, db } = await show({ guide: GUIDE });
  assert.equal(db, 1);
  const at = (s) => html.indexOf(s);
  assert.ok(at('class="kcard cmp"') > 0 && at('class="kcard guide-card"') > at('class="cmp-tbl"') && at('class="kcard guide-card"') < at('class="detail-side"'));
  assert.match(html, /<\/table><\/div>\s*<p class="fine">[^<]*<\/p>\s*<\/section><section class="kcard guide-card">/);
  const card = cut(html, '<section class="kcard guide-card">', '<aside class="detail-side">');
  assert.ok(card.includes('텐트 7종 &lt;b&gt;비교&lt;/b&gt;') && card.includes('텐트 &quot;원터치&quot; 7종 가격·스펙 비교표 보기 →'));
  assert.equal((card.match(/href="https:\/\/life\.shopping-log\.com\/guide\/sports-캠핑-텐트-20261201\/"/g) || []).length, 2);
  assert.ok(!/\/go\/|naver\.me|sponsored|판매 중인/.test(card));
});

test('가이드가 없거나 주소가 나쁘면 카드 없음, 나머지 화면은 같음', async () => {
  const base = (await show({})).html;
  assert.ok(!base.includes('guide-card'));
  for (const url of ['https://guide.shopping-log.com/guide/x/', 'https://evil.com/guide/x/', 'javascript:alert(1)']) {
    const h = (await show({ guide: { ...GUIDE, url } })).html;
    assert.equal(h, base, url);
    assert.ok(!h.includes('guide.shopping-log.com') && !h.includes('evil.com'));
  }
  assert.equal(strip((await show({ guide: GUIDE })).html), strip(base));
});

test('첫 화면·구매 버튼·head 는 그대로', async () => {
  const a = (await show({})).html, b = (await show({ guide: GUIDE })).html;
  for (const h of [a, b]) {
    assert.equal(cut(h, '<head', '</head>'), cut(a, '<head', '</head>'));
    assert.equal(cut(h, '<section class="kcard pd-hero">', '<div class="g2">'), cut(a, '<section class="kcard pd-hero">', '<div class="g2">'));
    for (const pos of ['hero', 'verdict', 'sticky', 'cmp']) assert.equal(h.split(`href="/go/1/?pos=${pos}"`).length, 2, pos);
    assert.ok(h.indexOf('ai-brief') > h.indexOf('pos=hero') && h.indexOf('ai-brief') < h.indexOf('pos=verdict'));
  }
  // 요약·카드를 걷어 내면 기존 화면과 글자 하나 다르지 않다(가격 위치 문구 포함)
  assert.ok(strip(a).includes('텐트 40개 중 <b>싼 쪽 하위 12%</b>, 중앙값 80,000원.'));
  assert.ok(!strip(a).includes('ai-brief'));
});

test('핵심 요약: 있는 값만, 정수 평점·빈 값·할인 문장은 싣지 않는다', async () => {
  assert.deepEqual(briefLines(DATA), [
    ['가격', '59,000원(2026-12-31 기준) · 같은 텐트 40개 중 싼 쪽 하위 12%, 중앙값 80,000원'],
    ['리뷰', '스토어 리뷰 1,234개 · 평균 평점 4.7 · 리뷰 신뢰도 높음'],
    ['추천·주의', '맞는 사람: 가격을 먼저 보는 분 — 같은 텐트 40개 중 싼 쪽 하위 12% / 신중할 사람: 설치가 번거로운 것이 싫은 분'],
  ]);
  for (const rating of [5, 4, null, undefined, '4.7', 0, 7.5]) assert.equal(briefLines({ ...DATA, rating })[1][1], '스토어 리뷰 1,234개 · 리뷰 신뢰도 높음', String(rating));
  assert.equal(briefLines({ ...DATA, reviews: 99999 })[1][1].startsWith('스토어 리뷰 10만+개'), true);
  assert.equal(briefLines({ ...DATA, pricePct: null, leafMedian: null })[0][1], '59,000원(2026-12-31 기준)');
  assert.deepEqual(briefLines({ ...DATA, checkedAt: '', reviews: 0, fit: [], unfit: [] }), []);                  // 기준일 없는 가격은 싣지 않는다
  assert.equal(briefLines({ ...DATA, price: null }).length, 2);
  assert.equal(briefLines({ ...DATA, fit: ['할인 시점을 노리던 분 — 표시 정가 대비 28% 낮음'], unfit: ['최저가만 찾는 분'] }).length, 2);
  assert.equal(aiBrief('상품', {}), '');
  const { html } = await show({ rating: 5, fit: ['<i>x</i>'] });
  const brief = cut(html, '<section class="kcard ai-brief">', '<div class="detail-cols">');
  assert.ok(brief.includes('상품 핵심 3줄 요약') && brief.includes('&lt;i&gt;x&lt;/i&gt;') && !brief.includes('평균 평점'));
  assert.ok(!/undefined|null|NaN|최저가|할인|서두르|마감|\/go\//.test(brief));
});

test('판매 종료 페이지: 대안 아래 가이드 카드(숫자 없음), 요약은 마지막 확인 가격만', async () => {
  const { html, status } = await show({ guide: GUIDE, ended: '2026-12-20' }, { published: false });
  assert.equal(status, 200);
  assert.ok(html.indexOf('guide-card') > html.indexOf('판매 중인 상품</h2>') && html.includes('noindex'));
  assert.ok(html.includes('텐트 &quot;원터치&quot; 가격·스펙 비교표 보기 →') && !html.includes('7종 가격·스펙'));
  assert.deepEqual(briefLines({ ...DATA, ended: '2026-12-20' }, { ended: true }), [['가격', '마지막 확인 가격 59,000원(2026-12-31 기준) — 현재 가격이 아닙니다'], ['리뷰', '판매 당시 스토어 리뷰 1,234개 · 평균 평점 4.7']]);
  assert.ok(!html.includes('/go/1/') && !html.includes('맞는 사람'));
  assert.ok(!(await show({ ended: '2026-12-20', guide: { ...GUIDE, url: 'https://guide.shopping-log.com/guide/x/' } }, { published: false })).html.includes('guide-card'));
});

// ── IndexNow 핵심 주소 ──────────────────────────────────────────
const KEY = 'a'.repeat(32);
const R = 'https://review.shopping-log.com';
function fake(input, { status = 200 } = {}) {
  const calls = { post: [], log: [] };
  const fetchFn = async (url, o) => { calls.post.push({ url, body: JSON.parse(o.body) }); if (status === 'down') throw new Error('ECONNRESET'); return new Response(status === 200 ? '' : `bad ${KEY}`, { status }); };
  const go = (...argv) => run({ argv, key: KEY, readFile: () => (typeof input === 'string' ? input : JSON.stringify(input)), fetchFn, log: (x) => calls.log.push(String(x)) });
  return { calls, go };
}

test('주소 정규화와 제외', () => {
  assert.equal(normalize('/p/123456'), `${R}/p/123456/`);
  assert.equal(normalize(`${R}/p/123456/?utm_source=x#a`), `${R}/p/123456/`);
  assert.equal(normalize('/c/식품/김치/'), `${R}/c/${encodeURIComponent('식품')}/${encodeURIComponent('김치')}/`);
  for (const bad of ['/p/abc/', '/go/123456/', '/vs/a-b/', '/', '/c/', 'http://review.shopping-log.com/p/123456/', 'https://shopping-log.com/p/123456/', 'https://naver.me/x', 'https://review.shopping-log.com.evil.com/p/123456/',
    { url: '/p/123456/', ended: '2026-12-01' }, { url: '/p/123456/', moved: 'https://shopping-log.com/blog/a/' }, { url: '/p/123456/', noindex: true }, { url: '/p/123456/', published: false }, null, 5, '']) {
    assert.equal(normalize(bad), null, JSON.stringify(bad));
  }
  const s = selectUrls({ c: ['/c/식품/', '/c/식품', '/c/가전/'], p: ['/p/111111/', `${R}/p/111111/`, '/p/222222/', { url: '/p/333333/', ended: 'x' }] });
  assert.deepEqual([s.urls.length, s.skipped, s.found], [4, 1, { c: 2, p: 2 }]);
  assert.equal(selectUrls(Array.from({ length: 900 }, (_, i) => `/p/${100000 + i}/`), { maxP: 9999 }).urls.length, MAX_TOTAL);
  assert.equal(selectUrls(Array.from({ length: 300 }, (_, i) => `/p/${100000 + i}/`)).urls.length, 100);
});

test('--dry(기본)는 전송 0, --apply 만 전송', async () => {
  const input = { c: ['/c/식품/'], p: ['/p/111111/', { url: '/p/222222/', noindex: true }] };
  for (const argv of [['--input', 'x.json'], ['--input', 'x.json', '--dry'], ['--input', 'x.json', '--apply', '--dry']]) {
    const f = fake(input);
    assert.equal(await f.go(...argv), 0);
    assert.equal(f.calls.post.length, 0, argv.join(' '));
  }
  const f = fake(input);
  assert.equal(await f.go('--input', 'x.json', '--apply'), 0);
  assert.deepEqual(f.calls.post.map((c) => new URL(c.url).host), ['api.indexnow.org', 'searchadvisor.naver.com']);
  assert.deepEqual(f.calls.post[0].body, { host: 'review.shopping-log.com', key: KEY, keyLocation: `${R}/${KEY}.txt`, urlList: [`${R}/c/${encodeURIComponent('식품')}/`, `${R}/p/111111/`] });
  assert.ok(!f.calls.log.join('\n').includes(KEY));
});

test('실패하면 종료 코드 1', async () => {
  for (const status of [422, 500, 'down']) {
    const f = fake(['/p/111111/'], { status });
    assert.equal(await f.go('--input', 'x.json', '--apply'), 1, String(status));
    assert.ok(!f.calls.log.join('\n').includes(KEY));
  }
  assert.equal(await fake(['/p/111111/']).go('--apply'), 1);                       // --input 없음
  assert.equal(await fake('{깨진').go('--input', 'x.json'), 1);                     // 읽기 실패
  assert.equal(await fake(['/go/1/']).go('--input', 'x.json', '--apply'), 1);      // 보낼 주소 0
  const noKey = { post: 0 };
  assert.equal(await run({ argv: ['--input', 'x', '--apply'], key: '', readFile: () => '["/p/111111/"]', fetchFn: async () => { noKey.post++; }, log: () => {} }), 1);
  assert.equal(noKey.post, 0);
});
