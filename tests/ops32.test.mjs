// OPS-32 (12/25) 비교표에서 판매 종료 상품 빼기. 실행: node --test tests/ops32.test.mjs
//   파일 읽기만 한다(DB·네트워크·빌드 없음). compare.ts 와 CompareTable.astro 를 그대로 불러 계산·렌더한다(사이트와 종료 목록만 시험값).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { transform } from '@astrojs/compiler';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { pickNear, OFF_DROP_SITES, OFF_DROP_NOTE } from '../src/lib/compare-off-rule.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const RULE = new URL('../src/lib/compare-off-rule.mjs', import.meta.url).href;
const load = (js) => import(`data:text/javascript,${encodeURIComponent(js)}`);

// compare.ts 의 import 세 줄만 시험값으로 바꾼다. slug = null 이면 본사이트
async function compareWith(slug, off) {
	const js = stripTypeScriptTypes(read('src/lib/compare.ts'))
		.replace(/^import \{ CURRENT_SUB \}.*$/m, `const CURRENT_SUB = ${JSON.stringify(slug && { slug })};`)
		.replace(/^import \{ OFF_PRODUCTS \}.*$/m, `const OFF_PRODUCTS = new Set(${JSON.stringify(off)});`)
		.replace("'./compare-off-rule.mjs'", JSON.stringify(RULE));
	return (await load(js)).compareForPost;
}
// .astro 를 발행과 같은 공백 압축으로 컴파일해 부품으로 돌려준다
async function astro(src, filename, imports) {
	const { code, diagnostics } = await transform(src, { filename, compact: true, internalURL: import.meta.resolve('astro/compiler-runtime'), resolvePath: async (s) => s });
	assert.equal(diagnostics.length, 0, filename);
	let js = stripTypeScriptTypes(code).replace(/^import "[^"]*type=style[^"]*";$/m, '');
	for (const [from, to] of Object.entries(imports)) js = js.replace(`'${from}'`, JSON.stringify(to));
	return `data:text/javascript,${encodeURIComponent(js)}`;
}
// BlogPost 에서 비교표를 그리는 두 줄만 떼어 실제 표 부품과 함께 그린다
//   12/29 CONV-02 ④ 반영 뒤: 표 부품이 DB 판매 종료 목록(off-products)·판정(off-rescue)도 불러서, compareWith 와 같은 종료 목록을 넘긴다
async function renderTable(comparison, compareTop = false, off = []) {
	const table = await astro(read('src/components/CompareTable.astro'), 'CompareTable.astro', {
		'../lib/compare-off-rule.mjs': RULE,
		'../lib/off-products': `data:text/javascript,${encodeURIComponent(`export const OFF_PRODUCTS = new Set(${JSON.stringify(off)});`)}`,
		'../lib/off-rescue.mjs': new URL('../src/lib/off-rescue.mjs', import.meta.url).href,
	});
	const lines = read('src/layouts/BlogPost.astro').split(/\r?\n/).filter((l) => l.includes('<CompareTable '));
	assert.equal(lines.length, 2);
	const page = await astro(`---\nimport CompareTable from './CompareTable.astro';\nconst { comparison, compareTop, posHref } = Astro.props;\n---\n${lines.join('\n')}`, 'Page.astro', { './CompareTable.astro': table });
	return (await AstroContainer.create()).renderToString((await import(page)).default, { props: { comparison, compareTop, posHref: (h, pos) => `${h}&pos=${pos}` } });
}
// 상품 번호 = 가격. 이 글은 100, 나머지는 가까운 순으로 110·90·130·70·200
const post = (n, extra = {}) => ({ id: `sports-10000${n}-20261201`, data: { title: `상품${n}`, productId: String(n), productPrice: n, category: '스포츠/레저>자전거>헬멧', pubDate: new Date('2026-12-01'), affiliateUrl: `https://naver.me/x${n}`, ...extra } });
const posts = [100, 110, 90, 130, 70, 200].map((n) => post(n));
const pids = (c) => c.rows.map((r) => r.price);

test('OPS-32 켠 사이트: 종료 상품만 빠지고 순서는 그대로, 다음으로 가까운 상품이 채운다', () => {
	const opt = { limit: 3, site: 'life', off: new Set(['b', 'e']), pidOf: (x) => x };
	assert.deepEqual(pickNear(['a', 'b', 'c', 'd', 'e'], opt), { near: ['a', 'c', 'd'], dropped: 1 });
	// 표에 나올 자리 밖의 종료 상품은 뺀 것으로 세지 않는다
	assert.deepEqual(pickNear(['a', 'c', 'd', 'e'], opt), { near: ['a', 'c', 'd'], dropped: 0 });
});

test('OPS-32 모두 종료면 빈 목록', () => {
	assert.deepEqual(pickNear(['a', 'b'], { limit: 4, site: 'life', off: new Set(['a', 'b']), pidOf: (x) => x }), { near: [], dropped: 2 });
});

test('OPS-32 켜는 사이트는 life 하나', () => {
	assert.deepEqual([...OFF_DROP_SITES], ['life']);
});

test('OPS-32 나머지 다섯 사이트는 종료 목록이 있어도 결과가 그대로', async () => {
	const none = (await compareWith('life', []))(posts[0], posts);
	assert.deepEqual(pids(none), [70, 90, 100, 110, 130]);
	for (const site of [null, 'digital', 'food', 'style', 'family']) {
		assert.deepEqual((await compareWith(site, ['110', '90', '130', '70', '200']))(posts[0], posts), none, String(site));
	}
});

test('OPS-32 life: 표의 행만 바뀌고 개수·순위·중간값·최저·최고·문장은 거르기 전 값', async () => {
	const { rows: before, offDropped: d0, ...same0 } = (await compareWith('life', []))(posts[0], posts);
	const { rows: after, offDropped: d1, ...same1 } = (await compareWith('life', ['110', '70']))(posts[0], posts);
	assert.deepEqual(same1, same0);
	assert.deepEqual([same1.groupSize, same1.rank, same1.median, same1.min, same1.max], [6, 3, 110, 70, 200]);
	assert.deepEqual([d0, d1], [0, 2]);
	assert.deepEqual(before.map((r) => r.price), [70, 90, 100, 110, 130]);
	assert.deepEqual(after.map((r) => r.price), [90, 100, 130, 200]);
});

test('OPS-32 화면: 안내 줄은 상품이 빠진 표에만 한 번, 이 글 한 줄만 남으면 표 없이 도착 지점만', async () => {
	const count = (h, s) => h.split(s).length - 1;
	const full = await renderTable((await compareWith('life', []))(posts[0], posts));
	assert.deepEqual([count(full, '<tr'), count(full, OFF_DROP_NOTE), count(full, 'id="compare-title"')], [6, 0, 1]);
	const cut = await renderTable((await compareWith('life', ['110', '70']))(posts[0], posts), false, ['110', '70']);
	assert.deepEqual([count(cut, '<tr'), count(cut, OFF_DROP_NOTE), count(cut, 'id="compare-title"')], [5, 1, 1]);
	assert.ok(!cut.includes('/go/110?') && !cut.includes('/go/70?') && cut.includes('/go/200?'));
	// 표 위치가 본문 위(food·INCA-01 시험군)든 아래든 같다
	for (const top of [false, true]) {
		const only = await renderTable((await compareWith('life', ['110', '90', '130', '70', '200']))(posts[0], posts), top, ['110', '90', '130', '70', '200']);
		assert.match(only.replace(/<!DOCTYPE html>/i, '').trim(), /^<span id="compare-title"[^>]*><\/span>$/);
	}
	assert.equal((await transform(read('src/layouts/BlogPost.astro'), { filename: 'BlogPost.astro' })).diagnostics.filter((d) => d.severity === 1).length, 0);
});

// 12/29 TASK-065: CONV-02 ④(비교표 DB 판매 종료 행 "판매 종료" 글자)와 함께 — life 는 행을 빼고, 나머지는 행을 두고 버튼 자리만 바꾼다
test('OPS-32 + CONV-02 ④ 공존: life 는 종료 상품을 빼고 안내 한 줄, 다른 다섯 사이트는 행 그대로·종료 행만 "판매 종료"', async () => {
	const count = (h, s) => h.split(s).length - 1;
	const off = ['110', '70'];
	const life = await renderTable((await compareWith('life', off))(posts[0], posts), false, off);
	assert.deepEqual([count(life, '<tr'), count(life, OFF_DROP_NOTE), count(life, '판매 종료')], [5, 1, 0]);
	for (const site of [null, 'digital', 'food', 'style', 'family']) {
		const h = await renderTable((await compareWith(site, off))(posts[0], posts), false, off);
		assert.deepEqual([count(h, '<tr'), count(h, OFF_DROP_NOTE), count(h, '판매 종료')], [6, 0, 2], String(site));
		assert.ok(!h.includes('/go/110?') && !h.includes('/go/70?') && h.includes('/go/90?') && h.includes('/go/130?'), String(site));
		assert.ok(h.includes('/blog/sports-10000110-20261201/') && h.includes('/blog/sports-1000070-20261201/'), String(site)); // 상품명 링크는 그대로
	}
	// 종료 목록이 비면 다섯 사이트 표도 전과 같다(버튼 4개)
	assert.equal(count(await renderTable((await compareWith(null, []))(posts[0], posts)), '가격 보기'), 4);
});

test('OPS-32 안내 줄 문구는 결재된 문장 그대로', () => {
	assert.equal(OFF_DROP_NOTE, '판매가 끝난 상품은 표에서 뺐습니다. 개수·순위·중간값·최저·최고 가격에는 들어 있습니다.');
});
