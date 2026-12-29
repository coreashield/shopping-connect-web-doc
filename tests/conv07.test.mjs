// CONV-07 상품 글의 할인율은 화면에 적힌 가격 기준보다 크게 나오지 않는다. 실행: node --test tests/conv07.test.mjs
//   파일 읽기만 한다(DB·네트워크·빌드 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { factsFor, CONV07_ON, CONV07_SKIP_SITE } from '../src/lib/facts-for.mjs';

const at = (p) => new URL(`../${p}`, import.meta.url);
const read = (p) => fs.readFileSync(at(p), 'utf8').replace(/\r\n/g, '\n');
const dataUrl = (js) => `data:text/javascript,${encodeURIComponent(js)}`;
const swap = (s, from, to) => { assert.equal(s.split(from).length, 2, from); return s.replace(from, to); };
// facts.ts 는 JSON 을 그냥 import 해서 node 로 바로 못 부른다 → 자료 줄만 빼고 부른다
const { reasonsOf } = await import(dataUrl(stripTypeScriptTypes(swap(read('src/lib/facts.ts'), "import raw from '../data/product_facts.json';", 'const raw = {};'))));

const SITES = [null, undefined, 'digital', 'style', 'family', 'life'];   // food 를 뺀 다섯 사이트(본사이트는 null)
const FIT = '검증된 상품을 원하는 분 — 리뷰 1,204개에 평점 4.8', UNFIT = '구성·옵션이 다른 제품을 찾는 분 — 아래 같은 분류 대안과 비교';
const deal = (n) => `할인 시점을 노리던 분 — 표시 정가 대비 ${n}% 낮음`, onlyPct = (n) => `할인율만 보고 고르는 분 — ${n}%는 표시 정가 기준이라 실제 시세와 다를 수 있음`;
// 사실값을 만드는 쪽과 같은 규칙으로 두 문장을 넣은 견본
const sample = (orig, discount, more = {}) => ({
	score: 80, label: '추천', orig, discount, rating: null, reviews: 12, leaf: '스노클링용품', leafN: 40, pricePct: null, brand: '브랜드', attrs: [],
	fit: [FIT, ...(discount >= 20 ? [deal(discount)] : [])], unfit: [UNFIT, ...(discount >= 50 ? [onlyPct(discount)] : [])], ...more,
});

test('부풀려진 할인율은 화면 가격 기준으로 줄고, 문장 속 숫자도 같이 바뀐다 (12/29 공개 화면의 실제 값)', () => {
	for (const [shown, orig, was, want] of [[479000, 499000, 18, 4], [86400, 96000, 30, 10], [26900, 49800, 62, 46]]) for (const site of SITES) {
		const r = factsFor(sample(orig, was), shown, site);
		assert.equal(r.discount, want); assert.equal(r.orig, orig);
		assert.deepEqual(r.fit, want >= 20 ? [FIT, deal(want)] : [FIT]);
		assert.deepEqual(r.unfit, want >= 50 ? [UNFIT, onlyPct(want)] : [UNFIT]);
	}
});

test('화면 가격이 정가와 같거나 비싸면 정가·할인율을 숨긴다 (두피 스케일러·캐리어·수유쿠션)', () => {
	for (const [shown, orig, was] of [[32000, 32000, 31], [198900, 190000, 22], [89000, 89000, 16], [49799, 49800, 62]]) {
		const r = factsFor(sample(orig, was), shown, null);
		assert.equal(r.orig, null); assert.equal(r.discount, null);
		assert.deepEqual(r.fit, [FIT]); assert.deepEqual(r.unfit, [UNFIT]);
		assert.ok(reasonsOf(r).every((x) => !x.includes('정가')));
	}
});

test('할인율을 올리지 않는다: 같거나 작게 보이던 글은 받은 값 그대로', () => {
	const f = sample(50000, 40);
	for (const shown of [30000, 25000, 12000, 1]) assert.equal(factsFor(f, shown, null), f, String(shown));
	assert.equal(factsFor(f, 30001, null), f);   // 반올림해서 같은 40%
});

test('할인이 없던 상품·화면 가격이 없는 글·사실값이 없는 글은 그대로', () => {
	const plain = sample(null, null), zero = sample(null, 0), f = sample(50000, 40);
	assert.equal(factsFor(plain, 10000, null), plain); assert.equal(factsFor(zero, 10000, null), zero);
	for (const p of [undefined, null, 0]) assert.equal(factsFor(f, p, null), f);
	assert.equal(factsFor(null, 10000, null), null);
});

test('food 는 #84 시험이 끝날 때까지 건드리지 않는다', () => {
	assert.equal(CONV07_SKIP_SITE, 'food');
	for (const [shown, orig, was] of [[173000, 188600, 16], [32000, 32000, 31], [198900, 190000, 22]]) { const f = sample(orig, was); assert.equal(factsFor(f, shown, 'food'), f); }
});

test('문장 경계: 20%·50% 부터만 남는다', () => {
	const at100 = (pct) => factsFor(sample(10000, 70), 10000 - pct * 100, null);
	assert.deepEqual(at100(20).fit, [FIT, deal(20)]); assert.deepEqual(at100(19).fit, [FIT]);
	assert.deepEqual(at100(50).unfit, [UNFIT, onlyPct(50)]); assert.deepEqual(at100(49).unfit, [UNFIT]);
});

test('할인 문장만 있던 추천 목록도 비지 않고, 사도 되는 이유도 비지 않는다', () => {
	const only = (more) => sample(27000, 27, { fit: [deal(27)], ...more });
	assert.deepEqual(factsFor(only(), 27000, null).fit, ['스노클링용품을(를) 찾으면서 브랜드 제품을 고려 중인 분']);
	assert.deepEqual(factsFor(only({ brand: '' }), 27000, null).fit, ['스노클링용품을(를) 찾으면서 이 구성을 고려 중인 분']);
	assert.deepEqual(factsFor(only(), 21000, null).fit, [deal(22)]);
	assert.deepEqual(reasonsOf(factsFor(only(), 27000, null)), ['스노클링용품을(를) 찾는다면 비교 후보로 볼 만합니다.']);
	// 빈 목록 문장은 만드는 쪽과 글자까지 같다
	assert.ok(read('review_site/scripts/build_product_pages.mjs').includes("fit.push(`${leaf}을(를) 찾으면서 ${brand ? brand + ' 제품을' : '이 구성을'} 고려 중인 분`)"));
});

test('받은 사실값은 바꾸지 않는다(같은 상품의 다른 글이 함께 쓴다)', () => {
	const f = sample(49800, 62), copy = structuredClone(f);
	factsFor(f, 26900, null); factsFor(f, 60000, null);
	assert.deepEqual(f, copy);
});

test('끄기: CONV07_ON = false 면 모든 사이트가 전과 같다', async () => {
	assert.equal(CONV07_ON, true);
	const off = await import(dataUrl(swap(read('src/lib/facts-for.mjs'), 'export const CONV07_ON = true;', 'export const CONV07_ON = false;')));
	for (const site of [...SITES, 'food']) { const f = sample(32000, 31); assert.equal(off.factsFor(f, 32000, site), f); }
});

test('글 화면은 이 규칙을 거친 사실값만 받는다', () => {
	const page = read('src/pages/blog/[...slug].astro');
	assert.equal(page.split('facts={').length, 2);
	assert.ok(page.includes('facts={factsFor(factsOf(pid), post.data.productPrice, CURRENT_SUB?.slug)}'));
});

test('실제 글 전부: food 는 그대로, 나머지는 할인율이 화면 가격 기준을 넘지 않고 문장·숫자가 맞는다', (t) => {
	const FACTS = JSON.parse(read('src/data/product_facts.json')), dir = at('src/content/blog/');
	let seen = 0, changed = 0, hidden = 0;
	for (const name of fs.readdirSync(dir)) {
		if (!/\.mdx?$/.test(name)) continue;
		const head = fs.readFileSync(new URL(encodeURIComponent(name), dir), 'utf8').slice(0, 6000), pick = (k) => head.match(new RegExp(`^${k}:\\s*"?([^"\\r\\n]+)"?`, 'm'))?.[1];
		const f = FACTS[pick('productId') ?? name.match(/-(\d{6,})-\d{8}\./)?.[1]], price = Number(pick('productPrice')) || undefined;
		if (!f) continue;
		seen++;
		if (/^식품/.test(pick('category') ?? '')) { assert.equal(factsFor(f, price, 'food'), f, name); continue; }
		const r = factsFor(f, price, null), pct = r.discount ?? 0;
		if (r !== f) { changed++; if (!pct) hidden++; }
		assert.ok(pct <= (f.discount ?? 0), name);
		if (pct && price) { assert.ok(price < r.orig, name); assert.ok(pct <= Math.round((1 - price / r.orig) * 100), name); }
		assert.equal(!!r.orig, !!pct, name);
		assert.ok(r.fit.length && r.unfit.length && reasonsOf(r).length, name);
		for (const x of [...r.fit, ...r.unfit, ...reasonsOf(r)]) { const m = x.match(/표시 정가 대비 (\d+)%| — (\d+)%는 표시 정가 기준/); if (m) assert.equal(Number(m[1] ?? m[2]), pct, name); }
	}
	assert.ok(seen > 5000);
	t.diagnostic(`사실값 있는 글 ${seen}편 · 바뀌는 글 ${changed}편(할인 숨김 ${hidden}편)`);
});

test('아침 작업: 글을 먼저 받고 사실값을 만든 뒤, 푸시 전에 한 번 더 받는다', () => {
	const bat = read('review_site/scripts/review_site_daily.bat'), lines = bat.split('\n'), find = (part) => lines.flatMap((l, i) => (l.includes(part) && !l.startsWith('rem') ? [i] : []));
	const pull = find('git pull --ff-only'), [build] = find('build_product_pages.mjs'), [push] = find('git push');
	assert.equal(pull.length, 2); assert.ok(pull[0] < build && build < pull[1] && pull[1] < push);
	assert.ok(/^[\x00-\x7f]*$/.test(bat));   // 한글이 섞이면 cmd 가 줄을 깨뜨린다
});
