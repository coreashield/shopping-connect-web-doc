// CON-23 (12/29, TASK-072 트랙 A) 라이브 오작성 정리. 실행: node --test tests/con23.test.mjs
//   파일 읽기와 gen_redirects 실행(임시 폴더)만 한다. DB·네트워크·빌드 없음.
//   매일 자동 발행이 글을 더하므로 "모든 글" 검사는 넣지 않는다. 이 PR 이 고친 글만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const post = (slug) => {
	const raw = read(`src/content/blog/${slug}.md`);
	const [, fm, body] = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
	return { raw, body, get: (k) => fm.match(new RegExp(`^${k}:\\s*"?(.*?)"?$`, 'm'))?.[1] };
};
const mixed = JSON.parse(read('src/data/mixed_products.json'));
const pruned = JSON.parse(read('src/data/pruned_posts.json'));

test('① 작업 메모·틀 글자가 남아 있지 않다', () => {
	const y = post('misc-858371616696791-20261121').body;
	assert.doesNotMatch(y, /무시하고|아래를 기준으로/);
	assert.equal(y.match(/^## 코스형과 단품형 야키니쿠 고르기$/gm)?.length, 1, '소제목은 한 번만');
	assert.doesNotMatch(post('misc-929717657875776-20260711').body, /AI가 작성 규칙|AI 오류|220AW/);
	assert.doesNotMatch(post('misc-953404315505024-20260709').body, /25~32자|persona|줄바꿈 X/);
	for (const s of ['misc-881321627397215-20261021', 'misc-940014667909312-20260915']) assert.doesNotMatch(post(s).body, /^\[브랜드\]/m, s);
});

test('② 제목에 SEO 메모가 없다', () => {
	for (const s of ['misc-867013546292481-20260717', 'misc-954463116304768-20260704', 'misc-955587184095328-20260605', 'misc-954935830245441-20260629']) {
		const t = post(s).get('title');
		assert.ok(t.length >= 15, s);
		assert.doesNotMatch(t, /SEO|키워드|—\s*$/, s);
	}
});

test('③ 사진 주소의 괄호가 짝이 맞는다(글자로 새지 않는다)', () => {
	const imgs = post('misc-855403625165152-20261009').body.split('\n').filter((l) => l.startsWith('!['));
	assert.ok(imgs.length >= 2);
	for (const l of imgs) {
		const url = l.slice(l.lastIndexOf('](') + 2, -1);
		assert.match(url, /^https:\/\/shop-phinf\.pstatic\.net\/[^\s()]+$/, l);
	}
});

test('④ 다른 상품 이름으로 나갔던 글: 이름·번호·구매 주소가 한 상품으로 맞는다', () => {
	for (const [slug, pid, old, name] of [
		['misc-807662789095073-20261227', '805551937991332', /게장|807662789095073|5zX28jIj/, /올도큐브/],
		['misc-809822161983938-20261208', '815890694943554', /유산균|VSL3|809822161983938/, /넥풀러/],
	]) {
		const p = post(slug);
		assert.doesNotMatch(p.raw, old, slug);
		assert.equal(p.get('productId'), pid);
		for (const k of ['title', 'productName', 'summary', 'description']) assert.match(p.get(k), name, `${slug} ${k}`);
		const go = [...p.body.matchAll(/\(\/go\/(\d+)\?u=([^)]+)\)/g)];
		assert.equal(go.length, 1, slug);
		assert.equal(go[0][1], pid);
		assert.equal(decodeURIComponent(go[0][2]), p.get('affiliateUrl'), '본문 링크 = 머리말 구매 주소');
		assert.ok(!mixed.ids[pid], '옮겨 간 상품은 뒤섞인 상품이 아니다');
	}
});

test('⑤ 뒤섞인 상품 목록: 번호가 올바르고, 그 상품으로 쓴 기존 글은 모두 정리 목록에 있다', () => {
	const ids = Object.keys(mixed.ids);
	assert.equal(ids.length, 17);
	for (const id of ids) assert.match(id, /^\d{15}$/);
	assert.equal(pruned.count, pruned.ids.length);
	assert.equal(new Set(pruned.ids).size, pruned.ids.length);
	const out = new Set(pruned.ids);
	for (const slug of ['misc-808747610162802-20260712', 'misc-808747610162802-20260923', 'misc-808730266486354-20260710', 'misc-808730266486354-20260816',
		'misc-808730266486354-20260915', 'misc-824592142415819-20261121', 'misc-805535600226658-20260718', 'misc-849380208198464-20260712', 'misc-849380208198464-20260910']) {
		assert.ok(out.has(slug), slug);
		assert.ok(mixed.ids[slug.split('-')[1]], slug);
	}
	for (const slug of ['misc-807662789095073-20261227', 'misc-809822161983938-20261208']) assert.ok(!out.has(slug), `${slug} 는 고쳐서 살린 글`);
});

test('⑥ 리뷰 페이지 생성기가 뒤섞인 상품을 페이지·사실값·가격 통계 세 곳에서 뺀다', async () => {
	process.env.SUPABASE_URL ||= 'http://127.0.0.1:9';
	process.env.SUPABASE_SERVICE_KEY ||= 'test';
	const m = await import('../review_site/scripts/build_product_pages.mjs');
	assert.deepEqual([...m.mixedProductIds()].sort(), Object.keys(mixed.ids).sort());
	const err = console.error; console.error = () => {};
	try { assert.equal(m.mixedProductIds(path.join(ROOT, 'src/data/없는파일.json')).size, 0, '목록을 못 읽어도 매일 갱신은 계속'); } finally { console.error = err; }
	const src = read('review_site/scripts/build_product_pages.mjs');
	assert.match(src, /if \(k && v && !MIXED\.has\(String\(p\.product_id\)\)\)/);
	assert.match(src, /facts\[id\] \|\| !p\.name \|\| MIXED\.has\(id\)\) continue;/);
	assert.match(src, /seen\.has\(id\) \|\| !p\.name \|\| MIXED\.has\(id\) \|\|/);
});

test('⑦ /travel/compare/ 는 여행 첫 화면으로 가고, 비교 글 주소와 기존 규칙은 그대로다', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'con23-'));
	try {
		fs.mkdirSync(path.join(dir, 'public'));
		fs.mkdirSync(path.join(dir, 'src/content/blog'), { recursive: true });
		const w = (slug, cat) => fs.writeFileSync(path.join(dir, `src/content/blog/${slug}.md`), `---\ntitle: "x"\ncategory: "${cat}"\n---\n`);
		w('misc-1-20260101', '식품>과일');
		w('misc-2-20260102', '디지털/가전>TV');
		w('misc-3-20260103', '패션의류>티셔츠');
		for (let i = 0; i < 2000; i++) w(`misc-9${i}-2026${String(200 + (i % 700)).padStart(4, '0')}`, '식품>과일');
		const run = (env) => { execFileSync(process.execPath, [path.join(ROOT, 'scripts/gen_redirects.mjs')], { cwd: dir, env: { ...process.env, SITE_CATEGORY: '', ...env }, stdio: 'pipe' }); return fs.readFileSync(path.join(dir, 'public/_redirects'), 'utf8').trim().split('\n').filter(Boolean); };
		const lines = run({});
		assert.equal(lines.length, 1990, '규칙 수 한도(2,000줄 아래)');
		assert.deepEqual(lines.slice(0, 4), ['/category/digital/ https://digital.shopping-log.com/ 301', '/category/food/ https://food.shopping-log.com/ 301', '/travel/compare/ /travel/ 301', '/travel/compare /travel/ 301']);
		assert.equal(lines.filter((l) => l.startsWith('/travel/')).length, 2);
		assert.ok(!lines.some((l) => /^\/travel\/compare\/[^ ]+/.test(l) || l.includes('*')), '글 주소에 걸리는 규칙 없음');
		assert.ok(lines.includes('/blog/misc-1-20260101/ https://food.shopping-log.com/blog/misc-1-20260101/ 301'));
		assert.ok(!lines.some((l) => l.includes('misc-3-')));
		assert.deepEqual(run({ SITE_CATEGORY: '식품' }), [], '서브 사이트에는 규칙이 없다');
	} finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('⑧ 비교 가이드: 뒤섞인 상품은 표·카드·추천에서 빠지고, 다른 상품과 원래 값은 그대로다', async () => {
	const { applyGuidePrices, blockMixed } = await import('../src/lib/guide-prices.mjs');
	const id = '849380208198464';
	const prices = { [id]: { status: 'ON', checkedAt: '2026-12-29', price: 19900 }, 1: { status: 'ON', checkedAt: '2026-12-29', price: 100 }, 2: { status: 'OFF', checkedAt: '2026-12-29' } };
	const b = blockMixed(prices, Object.keys(mixed.ids));
	assert.equal(prices[id].status, 'ON', '받은 값은 고치지 않는다');
	assert.deepEqual([b[id].status, b[1], b[2]], ['BLOCKED', prices[1], prices[2]]);
	assert.equal(Object.keys(b).length, 3, '가이드에 없는 번호를 더하지 않는다');
	assert.deepEqual(blockMixed(prices, []), prices);
	const guide = { products: [{ productId: '1', price: 100 }, { productId: id, price: 20000 }], picks: [{ productId: id }, { productId: '1' }], priceCheckedAt: '2026-11-18' };
	const r = applyGuidePrices(guide, b);
	assert.deepEqual([r.products.map((p) => p.productId), r.picks.map((k) => k.productId), r.nBlocked], [['1'], ['1'], 1]);
	assert.match(read('scripts/build_guide_prices.mjs'), /blockMixed\(entriesFromRows\(await readRows\(ids\), day\), mixedIds\)/);
});
