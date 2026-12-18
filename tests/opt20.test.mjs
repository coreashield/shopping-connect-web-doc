// OPT-20 (12/18 TASK-031) 규칙 테스트. 실행: node --test tests/opt20.test.mjs
//   파일 읽기만 한다(DB·네트워크·빌드 없음). 첫 화면 가이드 링크(src/lib/guide-promo.mjs)와 비교표 위치(src/lib/compare-top-rule.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promoGuideLink, guideIdOf, PROMO_EXCLUDED_GUIDES } from '../src/lib/guide-promo.mjs';
import { compareTopFor, TOP_ALL_SITES } from '../src/lib/compare-top-rule.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const split = JSON.parse(fs.readFileSync(path.join(root, 'src/data/inc01_compare_top.json'), 'utf8'));
const MAIN_TEST = new Set(split.test);
const blogIds = fs.readdirSync(path.join(root, 'src/content/blog')).filter((f) => /\.mdx?$/.test(f)).map((f) => f.replace(/\.mdx?$/, ''));
const guideIds = new Set(fs.readdirSync(path.join(root, 'src/content/guides')).filter((f) => /\.mdx?$/.test(f)).map((f) => f.replace(/\.mdx?$/, '').toLowerCase()));
// 12/18 전 규칙: 본사이트 빌드에서 시험군만
const oldRule = (id, site) => !site && MAIN_TEST.has(id);
const SUBS = ['digital', 'food', 'style', 'family', 'life'];

test('비교표: 본사이트는 INCA-01 시험군만 — 모든 글에서 이전 규칙과 같다', () => {
	assert.equal(split.test.length, 186);
	let diff = 0;
	for (const id of [...blogIds, ...split.control]) if (compareTopFor(id, null, MAIN_TEST) !== oldRule(id, null)) diff++;
	assert.equal(diff, 0);
	for (const id of split.test) assert.equal(compareTopFor(id, null, MAIN_TEST), true);
	for (const id of split.control) assert.equal(compareTopFor(id, null, MAIN_TEST), false);
});

test('비교표: digital·style·family·life 는 이전과 같다(false), food 만 전체 true', () => {
	assert.deepEqual([...TOP_ALL_SITES], ['food']);
	for (const site of SUBS) {
		let changed = 0;
		for (const id of blogIds) if (compareTopFor(id, site, MAIN_TEST) !== oldRule(id, site)) changed++;
		if (site === 'food') assert.equal(changed, blogIds.length);
		else assert.equal(changed, 0, site);
	}
	// 본사이트 시험군 id 가 서브사이트 빌드에 와도 digital 은 false
	assert.equal(compareTopFor(split.test[0], 'digital', MAIN_TEST), false);
});

test('가이드 링크: 혼입 17편은 모두 실제 가이드이고 첫 화면 링크에서 빠진다', () => {
	assert.equal(PROMO_EXCLUDED_GUIDES.size, 17);
	for (const id of PROMO_EXCLUDED_GUIDES) {
		assert.ok(guideIds.has(id), `가이드 파일 없음: ${id}`);
		assert.equal(promoGuideLink({ href: `/guide/${id}/`, query: '면도기', n: 7 }), null, id);
		// 퍼센트 인코딩된 주소로 와도 뺀다
		assert.equal(promoGuideLink({ href: `/guide/${encodeURIComponent(id)}/`, query: 'x', n: 7 }), null, id);
	}
});

test('가이드 링크: 나머지 가이드는 올리고, 없거나 잘못된 값이면 null', () => {
	const ok = [...guideIds].filter((id) => !PROMO_EXCLUDED_GUIDES.has(id));
	assert.ok(ok.length > 1000);
	for (const id of ok) assert.ok(promoGuideLink({ href: `/guide/${id}/`, query: 'q', n: 5 }), id);
	assert.deepEqual(promoGuideLink({ href: '/guide/living-발건강용품-발가락교정기-20261215/', query: '발가락교정기', n: 7 }),
		{ href: '/guide/living-발건강용품-발가락교정기-20261215/', label: '발가락교정기 7종 한눈에 비교하기' });
	assert.equal(promoGuideLink({ href: '/guide/a-b-20261215/', query: '가', n: 1 }).label, '가 비교 가이드 보기');
	assert.equal(promoGuideLink(null), null);
	assert.equal(promoGuideLink(undefined), null);
	assert.equal(promoGuideLink({ href: '', query: 'q', n: 3 }), null);
	assert.equal(promoGuideLink({ href: '/guide/x/', query: '', n: 3 }), null);
	assert.equal(promoGuideLink({ href: '/blog/x/', query: 'q', n: 3 }), null);
	assert.equal(guideIdOf('/guide/%EB%A9%B4/'), '면');
});
