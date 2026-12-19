// OPT-21 (12/18 TASK-031) 테스트. 실행: node --test review_site/tests/opt21.test.mjs
//   파일 읽기만 한다(DB·네트워크 없음). priceValidUntil 규칙, llms.txt 정적 서빙 설정, 홈 Organization.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { priceValidUntil, VALID_DAYS } from '../lib/offer.js';
import { priceValidUntil as webValid } from '../../src/lib/offer-valid.mjs';

const site = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(site, p), 'utf8');

test('priceValidUntil: 한국 날짜 + 30일, YYYY-MM-DD', () => {
	assert.equal(VALID_DAYS, 30);
	assert.equal(priceValidUntil(new Date('2026-12-18T01:00:00Z')), '2027-01-17');
	// UTC 로는 12/17 이지만 한국은 12/18 아침 → 12/18 기준
	assert.equal(priceValidUntil(new Date('2026-12-17T16:00:00Z')), '2027-01-17');
	assert.equal(priceValidUntil(new Date('2026-12-17T14:59:59Z')), '2027-01-16');
	assert.equal(priceValidUntil(new Date('2027-01-31T03:00:00Z')), '2027-03-02');
	assert.match(priceValidUntil(), /^\d{4}-\d{2}-\d{2}$/);
	assert.ok(priceValidUntil() > new Date().toISOString().slice(0, 10), '항상 오늘보다 뒤');
});

test('priceValidUntil: 웹문서(src/lib/offer-valid.mjs)와 리뷰 사이트 규칙이 같다', () => {
	for (const t of ['2026-01-01T00:00:00Z', '2026-02-28T15:00:00Z', '2026-12-31T14:59:59Z', '2026-12-31T15:00:00Z', '2028-02-28T20:00:00Z']) {
		assert.equal(webValid(new Date(t)), priceValidUntil(new Date(t)), t);
	}
});

test('llms.txt: 정적 파일로 있고, 함수를 거치지 않으며(_routes 제외), 크기가 작다', () => {
	const txt = read('public/llms.txt');
	assert.ok(txt.startsWith('# 쇼핑로그 리뷰'));
	assert.ok(Buffer.byteLength(txt) < 8 * 1024, `크기 ${Buffer.byteLength(txt)}`);
	for (const p of ['/p/', '/vs/', '/c/', '/about/', 'sitemap.xml', '/go/']) assert.ok(txt.includes(p), p);
	assert.doesNotMatch(txt, /최저가 보장|최저가입니다/);
	const routes = JSON.parse(read('public/_routes.json'));
	assert.ok(routes.exclude.includes('/llms.txt'));
	assert.ok(routes.exclude.includes('/robots.txt'));
});

test('홈 JSON-LD: Organization 이 본사이트와 같은 @id 를 쓰고 WebSite 는 그대로', () => {
	const src = read('functions/index.js');
	assert.match(src, /'@type': 'Organization', '@id': `\$\{SITE\.parent\}\/#organization`/);
	assert.match(src, /'@type': 'WebSite', publisher: \{ '@id': `\$\{SITE\.parent\}\/#organization` \}, name: SITE\.name/);
	assert.match(src, /'@type': 'SearchAction'/);
	assert.doesNotMatch(src, /aggregateRating/i);
});

test('상품 페이지: Offer 에 priceValidUntil, aggregateRating 은 여전히 없음', () => {
	const src = read('functions/p/[id].js');
	assert.match(src, /itemCondition: 'https:\/\/schema\.org\/NewCondition', url: canonical, priceValidUntil: priceValidUntil\(\)/);
	assert.doesNotMatch(src, /'aggregateRating'|aggregateRating:/);
});
