// review IndexNow 제출 테스트 (OPS-15). 실행: node --test review_site/tests/review_indexnow.test.mjs
//   가짜 fetch 만 쓴다 — 네트워크·DB 접속 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sinceFilter, pageUrls, batches, run, vsUrls } from '../scripts/indexnow.mjs';

const KEY = 'k'.repeat(32);
const HOME = 'https://review.shopping-log.com/';

// 상품 n개인 DB 와 IndexNow 두 곳을 흉내 낸다
function fake(n, { naver = 200, api = 200, db = 200 } = {}) {
  const calls = { get: [], post: [], log: [] };
  const fetchFn = async (url, o = {}) => {
    if (o.method === 'POST') {
      calls.post.push({ url, body: JSON.parse(o.body) });
      const s = url.includes('naver.com') ? naver : api;
      if (s === 'down') throw new Error('ECONNRESET');
      return new Response(s === 200 ? '' : `Invalid urls ${KEY}`, { status: s });
    }
    calls.get.push(url);
    if (db !== 200) return new Response('{"message":"x"}', { status: db });
    const from = Number(o.headers.Range.split('-')[0]);
    return Response.json(Array.from({ length: Math.max(0, Math.min(1000, n - from)) }, (_, i) => ({ product_id: String(from + i + 1) })));
  };
  const go = (...argv) => run({ argv, env: { SUPABASE_URL: 'http://db', SUPABASE_SERVICE_KEY: 'sk' }, key: KEY, fetchFn, log: (x) => calls.log.push(x) });
  return { calls, go };
}

test('날짜만 주면 한국 자정, 더하기 기호는 인코딩', () => {
  assert.equal(sinceFilter('2026-12-16'), '&built_at=gte.2026-12-16T00%3A00%3A00%2B09%3A00');
});

test('시각이 있으면 그대로', () => {
  for (const s of ['2026-12-15T15:00:00Z', '2026-12-16T00:00:00+09:00']) assert.equal(decodeURIComponent(sinceFilter(s)), `&built_at=gte.${s}`);
});

test('--since 값이 없거나 날짜가 아니면 전체 제출로 새지 않고 멈춘다', async () => {
  const { calls, go } = fake(5);
  await assert.rejects(go('--since'));
  await assert.rejects(go('--since', '--dry-run'));
  assert.equal(calls.get.length + calls.post.length, 0);
});

test('조회에 한국 자정 조건이 들어간다', async () => {
  const { calls, go } = fake(1);
  await go('--since', '2026-12-16');
  assert.match(calls.get[0], /published=eq\.true.*built_at=gte\.2026-12-16T00%3A00%3A00%2B09%3A00/);
});

test('홈은 빼고 상품 주소만 두 곳에 보낸다', async () => {
  const { calls, go } = fake(2);
  assert.equal(await go('--since', '2026-12-16'), 0);
  assert.equal(calls.post.length, 2);
  for (const p of calls.post) {
    assert.deepEqual(p.body.urlList, pageUrls(['1', '2']));
    assert.ok(!p.body.urlList.includes(HOME));
    assert.equal(p.body.keyLocation, `${HOME}${KEY}.txt`);
  }
});

test('0건이면 요청하지 않고 종료 코드 0', async () => {
  const { calls, go } = fake(0);
  assert.equal(await go('--since', '2026-12-16'), 0);
  assert.equal(calls.post.length, 0);
  assert.deepEqual(calls.log, ['새 상품 0건, 제출 생략']);
});

test('DB 읽기 실패는 0건으로 넘기지 않는다', async () => {
  const { calls, go } = fake(0, { db: 500 });
  await assert.rejects(go('--since', '2026-12-16'), /500/);
  assert.equal(calls.post.length, 0);
});

test('--dry-run 은 보내지 않고, 예시 3개까지, 키는 가린다', async () => {
  const { calls, go } = fake(5);
  assert.equal(await go('--since', '2026-12-16', '--dry-run'), 0);
  const out = calls.log.join('\n');
  assert.equal(calls.post.length, 0);
  assert.match(out, /대상 5개/);
  assert.equal(out.match(/\/p\/\d+\//g).length, 3);
  assert.ok(!out.includes(KEY));
});

test('10,000개씩 나눠 보낸다', async () => {
  assert.deepEqual(batches(Array(20001).fill('u')).map((b) => b.length), [10000, 10000, 1]);
  const { calls, go } = fake(12345);
  await go();
  assert.deepEqual(calls.post.map((p) => p.body.urlList.length), [10000, 2345, 10000, 2345]);
  assert.ok(calls.log.includes('IndexNow searchadvisor.naver.com 12345/12345 → 200'));
});

test('OPS-12 동작 유지: 네이버 실패·네트워크 오류는 1, api.indexnow.org 거절만이면 0, 본문의 키는 가림', async () => {
  const bad = fake(1, { naver: 422 });
  assert.equal(await bad.go(), 1);
  assert.ok(bad.calls.log.includes('  응답 본문: Invalid urls <key>'));
  assert.equal(await fake(1, { api: 403 }).go(), 0);
  const down = fake(1, { api: 'down' });
  assert.equal(await down.go(), 1);
  assert.equal(down.calls.post.length, 2);
});

test('비교 페이지는 새 상품 0건이어도 함께 보낸다', async () => {
  const { calls } = fake(0); const post = [];
  const fetchFn = async (u, o = {}) => { if (o.method === 'POST') { post.push(JSON.parse(o.body).urlList); return new Response(''); } return Response.json([]); };
  assert.equal(await run({ argv: ['--since', '2026-12-18'], env: {}, key: KEY, extra: ['https://review.shopping-log.com/vs/1-2/'], fetchFn, log() {} }), 0);
  assert.deepEqual(post, [['https://review.shopping-log.com/vs/1-2/'], ['https://review.shopping-log.com/vs/1-2/']]);
  assert.deepEqual(vsUrls('없는파일'), []);
});
