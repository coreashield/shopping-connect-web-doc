// OPT-26 review 정적 RSS 테스트. 실행: node --test review_site/tests/opt26.test.mjs
//   가짜 fetch·가짜 쓰기만 쓴다 — 네트워크·DB 접속·파일 쓰기 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { xmlEsc, itemFromRow, itemsFromVs, lastmodMap, pickItems, buildRss, run, MAX_ITEMS } from '../scripts/build_rss.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const row = (i, extra = {}) => ({ product_id: String(800000000000000 + i), name: `상품 ${i}`, cat_path: '가전>주방', score: 80, review_count: 1234, built_at: new Date(Date.UTC(2026, 11, 1) + i * 60000).toISOString(), ...extra });

test('① RSS 2.0 구조: rss·channel·item 의 title·link·pubDate·guid', () => {
  const xml = buildRss([itemFromRow(row(1))], { now: new Date('2026-12-18T00:00:00Z') });
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<rss version="2\.0"/);
  assert.match(xml, /<channel>[\s\S]*<\/channel>\n<\/rss>/);
  for (const t of ['title', 'link', 'description', 'language', 'lastBuildDate']) assert.match(xml.split('<item>')[0], new RegExp(`<${t}>`));
  const item = xml.match(/<item>([\s\S]*?)<\/item>/)[1];
  assert.match(item, /<title>상품 1 후기·장단점 — 리뷰 1,234개 분석<\/title>/);
  assert.match(item, /<link>https:\/\/review\.shopping-log\.com\/p\/800000000000001\/<\/link>/);
  assert.match(item, /<guid isPermaLink="true">https:\/\/review\.shopping-log\.com\/p\/800000000000001\/<\/guid>/);
  assert.match(item, /<pubDate>Tue, 01 Dec 2026 00:01:00 GMT<\/pubDate>/);
  assert.match(xml, /<atom:link href="https:\/\/review\.shopping-log\.com\/rss\.xml" rel="self"/);
});

test('① XML 이스케이프 & < > " \' 와 제어 문자 제거', () => {
  assert.equal(xmlEsc(`a&b<c>d"e'f`), 'a&amp;b&lt;c&gt;d&quot;e&apos;f');
  const xml = buildRss([itemFromRow(row(1, { name: `A&B <특가> "1+1" 'x'\u0007` }))]);
  const title = xml.match(/<item><title>([^<]*)<\/title>/)[1];
  assert.equal(title, 'A&amp;B &lt;특가&gt; &quot;1+1&quot; &apos;x&apos; 후기·장단점 — 리뷰 1,234개 분석');
  assert.doesNotMatch(xml, /\u0007/);
  // 이스케이프 안 된 & 가 없어야 한다
  assert.doesNotMatch(xml.replace(/&(amp|lt|gt|quot|apos);/g, ''), /&/);
});

test('리뷰 수 0 이면 "리뷰 n개" 없이, 10만+ 표기는 상품 페이지와 같다', () => {
  assert.equal(itemFromRow(row(1, { review_count: 0 })).title, '상품 1 후기·장단점');
  assert.match(itemFromRow(row(1, { review_count: 99999 })).title, /리뷰 10만\+개 분석$/);
});

test('② 최대 150건, 최신순, 같은 주소 중복 제거', () => {
  const items = Array.from({ length: 400 }, (_, i) => itemFromRow(row(i)));
  items.push({ ...items[399] });   // 중복
  const xml = buildRss(items);
  const links = [...xml.matchAll(/<item><title>[^<]*<\/title><link>([^<]+)</g)].map((m) => m[1]);
  assert.equal(MAX_ITEMS, 150);
  assert.equal(links.length, 150);
  assert.equal(new Set(links).size, 150);
  assert.equal(links[0], 'https://review.shopping-log.com/p/800000000000399/');
  const dates = [...xml.matchAll(/<pubDate>([^<]+)</g)].map((m) => Date.parse(m[1]));
  assert.deepEqual(dates, [...dates].sort((a, b) => b - a));
  assert.equal(pickItems(items, 5).length, 5);
});

test('비교 페이지: vs.json + 사이트맵 lastmod, 상품과 날짜로 섞임', () => {
  const vs = { '가전>주방': { href: '/vs/1-2/', title: '가 vs 나' } };
  const lm = lastmodMap('<urlset><url><loc>https://review.shopping-log.com/vs/1-2/</loc><lastmod>2026-12-17</lastmod></url></urlset>');
  const v = itemsFromVs(vs, lm, '2026-12-18');
  assert.deepEqual(v.map((x) => [x.link, x.date]), [['https://review.shopping-log.com/vs/1-2/', '2026-12-17']]);
  assert.equal(itemsFromVs(vs, {}, '2026-12-18')[0].date, '2026-12-18');
  const picked = pickItems([...v, itemFromRow(row(1))]);
  assert.equal(picked[0].link, 'https://review.shopping-log.com/vs/1-2/');   // 12/17 > 12/1
});

test('③ _routes.json: /rss.xml 은 함수 제외(정적), 기존 제외 유지', () => {
  const r = JSON.parse(fs.readFileSync(path.join(HERE, '../public/_routes.json'), 'utf8'));
  assert.ok(r.exclude.includes('/rss.xml'));
  for (const x of ['/style.css', '/favicon.svg', '/robots.txt', '/_data/*', '/vs/*']) assert.ok(r.exclude.includes(x), x);
  assert.ok(r.exclude.length + r.include.length <= 100, 'Cloudflare 규칙 100개 한도');
});

function fakeDb(rows, status = 200) {
  const calls = [];
  const fetchFn = async (url, o) => { calls.push({ url, method: o?.method || 'GET' }); return status === 200 ? Response.json(rows) : new Response('x', { status }); };
  return { calls, fetchFn };
}
const ENV = { SUPABASE_URL: 'http://db', SUPABASE_SERVICE_KEY: 'sk' };

test('④ --dry: DB GET 1회, 파일 쓰기 0건', async () => {
  const { calls, fetchFn } = fakeDb(Array.from({ length: 150 }, (_, i) => row(i)));
  const writes = [], log = [];
  const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'opt26-'));
  const code = await run({ argv: ['--dry'], env: ENV, pub, fetchFn, log: (x) => log.push(x), write: (f) => writes.push(f) });
  assert.equal(code, 0);
  assert.equal(writes.length, 0);
  assert.deepEqual(fs.readdirSync(pub), []);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.match(calls[0].url, /product_pages\?published=eq\.true&.*order=built_at\.desc&limit=150$/);
  assert.match(log[0], /항목 150 \(dry/);
});

test('쓰기 모드: rss.xml 한 파일, DB 실패·키 없음이면 쓰지 않고 1', async () => {
  const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'opt26-'));
  const writes = [];
  const ok = await run({ env: ENV, pub, fetchFn: fakeDb([row(1)]).fetchFn, log: () => {}, write: (f, s) => writes.push([f, s]) });
  assert.equal(ok, 0);
  assert.equal(writes.length, 1);
  assert.equal(path.basename(writes[0][0]), 'rss.xml');
  assert.equal(await run({ env: ENV, pub, fetchFn: fakeDb([], 500).fetchFn, log: () => {}, write: () => assert.fail('쓰면 안 됨') }), 1);
  assert.equal(await run({ env: {}, pub, fetchFn: fakeDb([]).fetchFn, log: () => {}, write: () => assert.fail('쓰면 안 됨') }), 1);
  assert.equal(await run({ env: ENV, pub, fetchFn: fakeDb([]).fetchFn, log: () => {}, write: () => assert.fail('항목 0 이면 쓰지 않음') }), 1);
});
