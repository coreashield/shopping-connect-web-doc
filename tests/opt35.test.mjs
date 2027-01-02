// OPT-35 되살림 글 화면 "한 줄 정리" 문장만 판매 중으로(구조화 데이터·head 불변). 실행: node --test tests/opt35.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { transform } from '@astrojs/compiler';
import { answerParagraph, revivedAnswer } from '../src/lib/summary.ts';
import { isRevived } from '../src/lib/sale-state.mjs';
import remarkDiscontinued from '../src/lib/remark-discontinued.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const BASE = '116bcfef8';   // OPT-35 분기 시점 main
const OPT35 = 'e2b320012';   // OPT-35 병합 커밋(#74)
const LAYOUT = 'src/layouts/BlogPost.astro';
const BAD = /삭제되어|구매할 수 없/;
const lineOf = (src, start) => src.split(/\r?\n/).find((l) => l.startsWith(start));

// 레이아웃에 적힌 두 줄(answer·screenAnswer)을 그대로 실행한다 — 시험용 복사본이 실제 코드와 어긋나지 않게
const src = read(LAYOUT);
const run = new Function('answerParagraph', 'revivedAnswer', 'CURRENT_SUB', 'p',
	`const { summary, productPrice, rating, reviewCount, priceCheckedAt, saleStatus, productStore, pubDate, updatedDate, comparison, revived } = p;
	const offHead = false;   // 1/2 OPT-37: 판매 종료 글만 true — 여기 글은 모두 아니다(tests/opt37.test.mjs 가 본다)
	${lineOf(src, 'const answer =')}
	${lineOf(src, 'const screenAnswer =')}
	return { answer, screenAnswer };`);
const answers = (p, sub = null) => run(answerParagraph, revivedAnswer, sub, p);
const post = { summary: '가벼운 우산이다.', productPrice: 22300, rating: 4.7, reviewCount: 120, priceCheckedAt: '2026-09-10', productStore: '가게', pubDate: new Date('2026-08-07'), comparison: null, revived: false };
const OLD_GONE = '가벼운 우산이다. 2026년 9월 기준 판매처 상품 페이지가 삭제되어 현재는 구매할 수 없다. 발행 당시 판매가는 22,300원이었다.';

test('OPT-35 되살림 글: 화면은 판매 중 문장, 구조화 데이터용 문장은 예전 그대로', () => {
	for (const sub of [null, { slug: 'food' }]) {
		const r = answers({ ...post, saleStatus: 'discontinued', revived: true }, sub);
		assert.equal(r.screenAnswer, '가벼운 우산이다. 현재 판매 중인 상품이며, 이 글에 적힌 판매가는 22,300원이다. 실제 가격은 판매처 표시가 기준이다.');
		assert.doesNotMatch(r.screenAnswer, BAD);
		assert.doesNotMatch(r.screenAnswer, /최저가|\d+월/, '최저가 표현·확인하지 않은 기준월 없음');
		assert.equal(r.answer, OLD_GONE);
	}
	const none = answers({ ...post, productPrice: undefined, saleStatus: 'discontinued', revived: true });
	assert.equal(none.screenAnswer, '가벼운 우산이다. 현재 판매 중인 상품이며, 가격은 판매처 표시가 기준이다.');
});

test('OPT-35 되살림이 아닌 글: 판매 종료 글은 예전 문장, 판매 중 글도 무변경', () => {
	const gone = answers({ ...post, saleStatus: 'discontinued' });
	assert.equal(gone.screenAnswer, OLD_GONE);
	assert.equal(gone.answer, OLD_GONE);
	const on = answers({ ...post, saleStatus: 'on_sale', comparison: { sentence: '같은 우산 10개 중 3번째다.' } });
	assert.equal(on.screenAnswer, '가벼운 우산이다. 2026년 9월 기준 가게 판매가는 22,300원이고 구매자 평점은 5점 만점에 4.7점(리뷰 120개)이다. 같은 우산 10개 중 3번째다.');
	assert.equal(on.screenAnswer, on.answer);
});

test('OPT-35 실제 되살림 글 전체: 화면 문장에 삭제 문구 0, 본문 되살림 목록과 화면 판정이 같은 글', (t) => {
	const facts = JSON.parse(read('src/data/product_facts.json'));
	const off = new Set(JSON.parse(read('src/data/off_products.json')).map(String));
	const revivable = new Set(Object.keys(facts).filter((id) => !off.has(id)));   // remark-discontinued.mjs revivable() 과 같은 식
	const plug = remarkDiscontinued({ revivable });
	const dir = new URL('../src/content/blog/', import.meta.url);
	const diff = [], bad = [];
	let revivedCount = 0;
	for (const f of fs.readdirSync(dir)) {
		if (!/\.mdx?$/.test(f)) continue;
		const fm = fs.readFileSync(new URL(encodeURIComponent(f), dir), 'utf8').split(/^---\s*$/m)[1] || '';
		const get = (k) => fm.match(new RegExp(`^${k}:\\s*"?(.*?)"?\\s*$`, 'm'))?.[1];
		if (get('saleStatus') !== 'discontinued') continue;
		const pid = get('productId') ?? f.match(/-(\d{6,})-\d{8}\.mdx?$/)?.[1];
		const screen = isRevived({ productId: pid, saleStatus: 'discontinued', hasFacts: !!facts[pid], off });
		const tree = { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'link', url: '/go/1?u=x', children: [{ type: 'text', value: 'x' }] }] }] };
		plug(tree, { path: f, data: { astro: { frontmatter: { saleStatus: 'discontinued', productId: pid } } } });
		if (screen !== (tree.children[0].children[0].type === 'link')) diff.push(f);
		if (!screen) continue;
		revivedCount++;
		if (BAD.test(revivedAnswer(get('summary'), Number(get('productPrice')) || undefined))) bad.push(f);
	}
	t.diagnostic(`되살림 글 ${revivedCount}편`);   // 매일 자료가 바뀌므로 편수는 고정하지 않는다
	assert.deepEqual(diff, []);
	assert.deepEqual(bad, []);
});

test('OPT-35 BlogPost: 바뀐 것은 화면 카드 한 줄뿐, <head>·answer·JSON-LD 줄 그대로, 컴파일 오류 0', async () => {
	const before = execFileSync('git', ['show', `${BASE}:${LAYOUT}`], { encoding: 'utf8' }).split(/\r?\n/);
	const now = src.split(/\r?\n/);
	const head = (ls) => ls.slice(ls.findIndex((l) => l.includes('<html')), ls.findIndex((l) => l.includes('<body')));
	assert.deepEqual(head(now), head(before));
	for (const key of ['summary={answer}', 'const discontinued =', 'const productLd', 'application/ld+json']) {
		assert.deepEqual(now.filter((l) => l.includes(key)), before.filter((l) => l.includes(key)), key);
	}
	// 이 두 줄은 1/2 OPT-37 이 고쳤다(판매 종료 글만, tests/opt37.test.mjs) → OPT-35 가 안 바꿨다는 것은 그 병합 커밋으로 본다(opt33 과 같은 방식)
	const then = execFileSync('git', ['show', `${OPT35}:${LAYOUT}`], { encoding: 'utf8' }).split(/\r?\n/);
	for (const key of ['const answer =', 'const metaDescription']) {
		const was = before.filter((l) => l.includes(key));
		assert.equal(was.length, 1, key);
		assert.deepEqual(then.filter((l) => l.includes(key)), was, key);
	}
	const body = now.slice(now.findIndex((l) => l.includes('<body'))).join('\n');
	assert.doesNotMatch(body, /\{answer\b/, '화면은 screenAnswer 만 쓴다');
	const r = await transform(src, { filename: LAYOUT });
	assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
});
