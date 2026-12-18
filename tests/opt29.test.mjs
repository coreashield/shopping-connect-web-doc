// OPT-29 (TASK-042) /travel/ 만료 정리 + /travel/compare/ 경로. 실행: node --test tests/opt29.test.mjs
//   정적 검사 + 순수 함수 + @astrojs/compiler 변환. 빌드·네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transform } from '@astrojs/compiler';
import { effectiveTripStatus, kstToday, onSaleCount, travelCompareNoindex, TRAVEL_COMPARE_BASE } from '../src/lib/travel-compare.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const fm = (s, k) => (s.match(new RegExp(`^${k}: "?([^"\\r\\n]+)"?`, 'm')) || [])[1];

test('① 출발일이 지난 여행 글은 frontmatter 도 sold_out, 안 지난 글은 그대로', () => {
  const dir = path.join(ROOT, 'src/content/travel');
  let ended = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    const dep = fm(s, 'departureDate'); const st = fm(s, 'status');
    if (dep < '2026-12-18') { assert.equal(st, 'sold_out', f); ended++; } else assert.notEqual(st, 'sold_out', f);
  }
  assert.equal(ended, 5);
});

test('① 출발일 자동 판정: 지나면 sold_out, 당일·미래는 원래 상태', () => {
  assert.equal(effectiveTripStatus('available', '2026-10-04', '2026-12-18'), 'sold_out');
  assert.equal(effectiveTripStatus('urgent', '2026-12-17', '2026-12-18'), 'sold_out');
  assert.equal(effectiveTripStatus('available', '2026-12-18', '2026-12-18'), 'available');
  assert.equal(effectiveTripStatus('confirmed', '2027-04-02', '2026-12-18'), 'confirmed');
  assert.equal(effectiveTripStatus('sold_out', '2027-04-02', '2026-12-18'), 'sold_out');
  assert.equal(effectiveTripStatus('available', '', '2026-12-18'), 'available');   // 날짜 없음 → 건드리지 않음
  assert.equal(kstToday(new Date('2026-12-18T15:30:00Z')), '2026-12-19');            // 한국 자정 기준
});

test('① TravelPost: 판정값이 버튼·JSON-LD availability·배지·종료 안내에 모두 쓰인다', () => {
  const s = read('src/layouts/TravelPost.astro');
  assert.match(s, /status: rawStatus/);
  assert.match(s, /const status = effectiveTripStatus\(rawStatus, departureDate\);/);
  assert.match(s, /const onSale = status !== 'sold_out';/);
  assert.match(s, /availability: AVAILABILITY\[status\]/);
  assert.match(s, /sold_out: 'https:\/\/schema\.org\/SoldOut'/);
  assert.match(s, /href=\{onSale \? goHref : '#'\}/);
  assert.match(s, /\{!onSale && <p class="ended"/);
  assert.match(read('src/pages/travel/index.astro'), /STATUS_LABEL\[effectiveTripStatus\(t\.data\.status, t\.data\.departureDate\)\]/);
});

test('② /travel/compare/ 는 /travel/ 아래(OPT-25 구글 핵심 허용 경로와 호환)', async () => {
  assert.equal(TRAVEL_COMPARE_BASE, '/travel/compare/');
  assert.ok(fs.existsSync(path.join(ROOT, 'src/pages/travel/compare/[...slug].astro')));
  const p = `${TRAVEL_COMPARE_BASE}fukuoka-yufuin-bus-tour/`;
  assert.ok(p.startsWith('/travel/'));
  // OPT-25(#59)가 병합돼 있으면 실제 판정 함수로도 확인한다
  const gc = path.join(ROOT, 'src/lib/google-core.mjs');
  if (fs.existsSync(gc)) { const { isGoogleCorePath } = await import(pathToFileURL(gc).href); assert.equal(isGoogleCorePath(p, []), true); }
  // 본체 사이트에만: getTravelGuides 는 서브 빌드에서 빈 목록
  assert.match(read('src/lib/site.ts'), /export async function getTravelGuides\(\)[\s\S]{0,120}if \(SITE_CATEGORY\) return \[\];/);
  // GuidePost 기본값은 기존 /guide/ 그대로
  const g = read('src/layouts/GuidePost.astro');
  assert.match(g, /basePath = '\/guide\/', noindex = false/);
  assert.match(g, /const url = `\$\{SITE_URL\}\$\{basePath\}\$\{slug\}\/`;/);
});

test('③ 판매 중 3개 미만이면 noindex', () => {
  const P = (status) => ({ status });
  assert.equal(onSaleCount([P('ON'), P(), P('OFF')]), 2);
  assert.equal(travelCompareNoindex([P('ON'), P('ON'), P('OFF'), P('OFF')]), true);
  assert.equal(travelCompareNoindex([P('ON'), P(), P('ON'), P('OFF')]), false);
  assert.equal(travelCompareNoindex([]), true);
  assert.match(read('src/pages/travel/compare/[...slug].astro'), /noindex=\{noindex\}/);
});

test('④ @astrojs/compiler 변환 오류 0', async () => {
  for (const f of ['src/layouts/TravelPost.astro', 'src/layouts/GuidePost.astro', 'src/pages/travel/index.astro', 'src/pages/travel/compare/[...slug].astro']) {
    const r = await transform(read(f), { filename: f });
    assert.deepEqual(r.diagnostics.filter((d) => d.severity === 1), [], f);
  }
});

test('TASK-046 isTravel: 기본값 false 면 기존 /guide/ 출력에 사진·코스·특징 없음, /travel/compare/ 만 켬', async () => {
  const s = read('src/layouts/GuidePost.astro');
  assert.match(s, /isTravel = false \} = Astro\.props;/);
  for (const k of ['pick-img', 'tbl-img']) assert.equal((s.match(new RegExp(`\\{isTravel && <img[^>]*class="${k}"`, 'g')) || []).length, 1, k);
  assert.match(s, /\{hasSpec && <th>\{isTravel \? '코스·특징' : '규격'\}<\/th>\}/);
  assert.equal((s.match(/코스·특징/g) || []).length, 2);              // 주석 1 + 조건부 머리 1 (무조건 출력 0)
  assert.doesNotMatch(read('src/pages/guide/[...slug].astro'), /isTravel/);
  assert.match(read('src/pages/travel/compare/[...slug].astro'), /isTravel=\{true\}/);
  const r = await transform(s, { filename: 'GuidePost.astro' });
  assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
});

test('TRV-01 비교 글: 최고 평점이 아닌 상품에 "평점이 가장 높은"이 없다', () => {
  const dir = path.join(ROOT, 'src/content/travel-guides');
  const claim = /평점이 가장 높은/;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    const json = (k) => JSON.parse(s.match(new RegExp(`^${k}: (.*)$`, 'm'))[1]);
    const prods = json('products');
    const max = Math.max(...prods.map((p) => p.rating ?? 0));
    for (const pk of json('picks')) {
      if (claim.test(`${pk.label} ${pk.reason}`)) assert.equal(prods.find((p) => p.productId === pk.productId).rating, max, `${f} ${pk.label}`);
    }
    assert.doesNotMatch(s.replace(/^(picks|products): .*$/gm, ''), claim, f);   // 어느 상품인지 알 수 없는 문장
  }
});

test('TRV-01 /travel/: noindex 아닌 비교 글로 가는 링크', () => {
  const s = read('src/pages/travel/index.astro');
  assert.match(s, /\(await getTravelGuides\(\)\)\.filter\(\(g\) => !travelCompareNoindex\(g\.data\.products\)\)/);
  assert.match(s, /href=\{`\$\{TRAVEL_COMPARE_BASE\}\$\{g\.id\}\/`\}/);
});

test('TASK-046 1호 글: 본문 중복 표 없음, 5개 상품 모두 spec·사진', () => {
  const s = read('src/content/travel-guides/fukuoka-yufuin-beppu-bus-tour.md');
  assert.equal((s.match(/^\|/gm) || []).length, 0);
  const prods = JSON.parse(s.match(/^products: (.*)$/m)[1]);
  assert.equal(prods.length, 5);
  for (const p of prods) { assert.ok(p.spec); assert.match(p.image, /^https:\/\/shop-phinf\.pstatic\.net\//); assert.equal(p.status, 'ON'); }
});
