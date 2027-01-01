// CON-23 (12/29, TASK-072 트랙 A) 라이브 오작성 정리. 실행: node --test tests/con23.test.mjs
//   파일 읽기와 gen_redirects 실행(임시 폴더)만 한다. DB·네트워크·빌드 없음.
//   매일 자동 발행이 글을 더하므로 "모든 글" 검사는 넣지 않는다. 이 PR 이 고친 글만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transform } from '@astrojs/compiler';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import remarkDiscontinued from '../src/lib/remark-discontinued.mjs';
import remarkBuyLinkRel from '../src/lib/remark-buy-link-rel.mjs';
import { dropMixed, hidesBuy, stripBuyLinks, withoutBuyLinks } from '../src/lib/mixed-products.mjs';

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
	assert.doesNotMatch(post('misc-881321627397215-20261021').body, /^\[브랜드\]/m);
});

test('② 제목에 SEO 메모가 없다', () => {
	for (const s of ['misc-867013546292481-20260717', 'misc-954463116304768-20260704', 'misc-955587184095328-20260605']) {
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
	// DB 행을 바로잡으면 목록에서 번호를 지운다. 그래도 이 시험이 깨지지 않게 개수는 고정하지 않는다
	const ids = Object.entries(mixed.ids);
	assert.ok(ids.length > 0, '모두 고쳐서 비었으면 목록·읽는 코드·이 시험을 함께 지운다');
	for (const [id, why] of ids) { assert.match(id, /^\d{15}$/); assert.ok(why.length >= 10, id); }
	assert.equal(pruned.count, pruned.ids.length);
	assert.equal(new Set(pruned.ids).size, pruned.ids.length);
	const out = new Set(pruned.ids);
	for (const slug of ['misc-808747610162802-20260712', 'misc-808747610162802-20260923', 'misc-808730266486354-20260710', 'misc-808730266486354-20260816',
		'misc-808730266486354-20260915', 'misc-824592142415819-20261121', 'misc-805535600226658-20260718', 'misc-849380208198464-20260712', 'misc-849380208198464-20260910']) {
		if (mixed.ids[slug.split('-')[1]]) assert.ok(out.has(slug), slug);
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
	assert.match(src, /^const MIXED = mixedProductIds\(\);$/m);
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
	const b = blockMixed(prices, [id, '805439872971456']);
	assert.equal(prices[id].status, 'ON', '받은 값은 고치지 않는다');
	assert.deepEqual([b[id].status, b[1], b[2]], ['BLOCKED', prices[1], prices[2]]);
	assert.equal(Object.keys(b).length, 3, '가이드에 없는 번호를 더하지 않는다');
	assert.deepEqual(blockMixed(prices, []), prices);
	const guide = { products: [{ productId: '1', price: 100 }, { productId: id, price: 20000 }], picks: [{ productId: id }, { productId: '1' }], priceCheckedAt: '2026-11-18' };
	const r = applyGuidePrices(guide, b);
	assert.deepEqual([r.products.map((p) => p.productId), r.picks.map((k) => k.productId), r.nBlocked], [['1'], ['1'], 1]);
	const src = read('scripts/build_guide_prices.mjs');
	assert.match(src, /blockMixed\(entriesFromRows\(await readRows\(ids\), day\), mixedIds\)/);
	assert.match(src, /^try \{ mixedIds = Object\.keys\(JSON\.parse\(fs\.readFileSync\(path\.join\(HERE, '\.\.', 'src', 'data', 'mixed_products\.json'\)/m);
});

test('⑨ 뒤섞인 상품을 뺀 비교 가이드 2편: 제목·본문의 개수와 번호가 남은 상품과 맞는다', () => {
	for (const [slug, gone, name, n] of [
		['baby-유아침구-속싸개-20261118', '849380208198464', /오우아/, 6],
		['interior-침구단품-차렵이불-호텔차렵이불-20261108', '805535600226658', /에이트룸/, 5],
	]) {
		const raw = read(`src/content/guides/${slug}.md`);
		assert.ok(!raw.includes(gone), slug);
		assert.doesNotMatch(raw, name, slug);
		const fm = raw.split('\n---\n')[0], items = fm.split('\nproducts:\n')[1].split('\nfaq:')[0];
		const ids = [...items.matchAll(/productId: "(\d+)"/g)].map((m) => m[1]);
		assert.equal(ids.length, n, slug);
		for (const [, id] of fm.split('\npicks:\n')[1].split('\nproducts:')[0].matchAll(/productId: "(\d+)"/g)) assert.ok(ids.includes(id), `${slug} 추천 ${id}`);
		assert.deepEqual([...raw.matchAll(/^### (\d+)\. .*$/gm)].map((m) => +m[1]).slice(-n), ids.map((_, i) => i + 1), slug);
		assert.match(fm, new RegExp(`^title: ".*${n}종 비교`, 'm'));
		// 남은 개수보다 큰 "N종·N개 상품·N번"이 없다
		for (const [t, k] of raw.matchAll(/(\d+)(?:종 |종비|개 상품|번(?:은|과|이|\s))/g)) assert.ok(+k <= n, `${slug} "${t}"`);
	}
});

// 2027-01-01 추가(PM B 결재 12/31 21:5x·1/1 09:5x): 분류 모음과 글 화면. 규칙 시험은 번호를 여기 고정한다 — 상품을 바로잡아 목록에서 빼도 깨지지 않게
const IDS = { 808730266486354: 'x', 808747610162802: 'x', 824592142415819: 'x', 805535600226658: 'x', 849380208198464: 'x', 807662789095073: 'x', 809822161983938: 'x' };
const HIDE = ['808730266486354-20260710', '808730266486354-20260816', '808730266486354-20260915', '808747610162802-20260712', '808747610162802-20260923', '824592142415819-20261121', '805535600226658-20260718'];
const js = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const astro = async (src, filename, imports = {}) => {
	const { code } = await transform(src, { filename, compact: true, internalURL: import.meta.resolve('astro/compiler-runtime'), resolvePath: async (s) => s });
	let out = stripTypeScriptTypes(code).replace(/^import "[^"]*type=style[^"]*";$/gm, '');
	for (const [from, to] of Object.entries(imports)) { assert.ok(out.includes(`'${from}'`), from); out = out.replaceAll(`'${from}'`, JSON.stringify(to)); }
	return js(out);
};

test('⑩ 분류 모음 화면: 뒤섞인 상품은 카드·개수·가격 통계·ItemList·대표 사진에서 빠지고 나머지는 처음부터 없던 것과 같다', async () => {
	const blank = await astro('<i></i>', 'Blank.astro');
	const head = await astro('---\nconst { imageUrl } = Astro.props;\n---\n<meta name="thumb" content={imageUrl} />', 'Head.astro');
	const render = async (ids, posts) => {
		const page = await astro(read('src/pages/topic/[topic].astro').replace('Astro.site)', "'https://x.test')"), 'topic.astro', {
			'../../lib/canonical': js("export const pidOf = (p) => p.data.productId ?? p.id.match(/-(\\d{6,})-\\d{8}$/)?.[1]; export const primaryIds = (a) => { const m = new Map(); for (const p of a) if (!m.has(pidOf(p))) m.set(pidOf(p), p.id); return m; };"),
			'../../lib/snippet': js('export const postThumb = (h) => h; export const listThumb = (a) => a[0]?.data.heroImage;'),
			'../../lib/site': js('export const getPosts = async () => [];'), '../../lib/categories': js('export const topicHubs = () => [];'), '../../consts': js("export const SITE_TITLE = 's';"),
			'../../lib/mixed-products.mjs': pathToFileURL(path.join(ROOT, 'src/lib/mixed-products.mjs')).href, '../../data/mixed_products.json': js(`export default { ids: ${JSON.stringify(ids)} };`),
			'../../components/BaseHead.astro': head, '../../components/Header.astro': blank, '../../components/Footer.astro': blank,
		});
		const box = await AstroContainer.create();
		return box.renderToString((await import(page)).default, { props: { sub: '주방가구', posts }, partial: false });
	};
	const p = (pid, price, file = pid) => ({ id: `misc-${file}-20261201`, data: { title: `상품${pid}`, productId: pid, productPrice: price, productStore: `s${pid}`, heroImage: `/${pid}.jpg`, affiliateUrl: `https://naver.me/x${price}`, pubDate: new Date('2026-12-01') } });
	const bad = p('808730266486354', 999000), saved = p('805551937991332', 300, '807662789095073');   // saved = 파일 이름만 뒤섞인 번호(고쳐서 살린 글)
	const good = [p('100000000000001', 100), p('100000000000002', 200)];
	const html = await render(IDS, [bad, ...good, saved]);
	assert.ok(!html.includes('808730266486354') && !html.includes('999,000'), html);
	assert.match(html, /805551937991332/);
	assert.match(html, /"numberOfItems":3/);
	assert.match(html, />최고<\/dt><dd[^>]*>300원</);
	assert.equal(html, await render(IDS, [...good, saved]), '나머지 화면은 그대로');
	assert.match(await render({}, [bad, ...good, saved]), /\/go\/808730266486354\?/, '목록에서 번호를 지우면 돌아온다');
	assert.match(read('src/pages/topic/[topic].astro'), /return topicHubs\(posts, 15\)\.map/, '허브를 만드는 기준은 거르기 전 글 15개');
});

test('⑪ 뒤섞인 상품 글 7편: 구매 버튼과 본문 구매 링크가 사라지고 나머지 본문은 그대로다', async () => {
	const md = await createMarkdownProcessor({ remarkPlugins: [remarkDiscontinued, remarkBuyLinkRel] });
	const body = async (slug) => (await md.render(post(slug).body, { frontmatter: { productId: post(slug).get('productId'), saleStatus: post(slug).get('saleStatus') } })).code;
	const LINK = /<p><a href="\/go\/[^"]*"[^>]*>[^<]*<\/a><\/p>\n?/;
	const hide = (slug) => hidesBuy({ productId: post(slug).get('productId'), saleStatus: post(slug).get('saleStatus') }, IDS);
	for (const s of HIDE) {
		const html = await body(`misc-${s}`), cut = stripBuyLinks(html);
		assert.equal(hide(`misc-${s}`), true, s);
		assert.match(html, LINK, s);
		assert.equal(cut, html.replace(LINK, ''), s);
		assert.doesNotMatch(cut, /\/go\/|naver\.me/, s);
	}
	// 고쳐서 살린 글 2편과 이미 판매 종료로 버튼이 없는 글 2편은 대상이 아니다
	for (const s of ['807662789095073-20261227', '809822161983938-20261208', '849380208198464-20260712', '849380208198464-20260910']) assert.equal(hide(`misc-${s}`), false, s);
	assert.match(await body('misc-807662789095073-20261227'), /\/go\/805551937991332/);
	assert.equal(stripBuyLinks('<p>가 <a href="https://naver.me/x">나</a> 다 <a href="/guide/">라</a></p>'), '<p>가 나 다 <a href="/guide/">라</a></p>');
});

test('⑫ 글 화면이 위 규칙을 쓴다: 구매 주소를 넘기지 않고 본문을 바꿔 그린다', () => {
	const src = read('src/pages/blog/[...slug].astro');
	assert.match(src, /affiliateUrl=\{hideBuy \? undefined : post\.data\.affiliateUrl\}/);
	assert.match(src, /await render\(hideBuy \? withoutBuyLinks\(post\) : post\)/);
	assert.match(src, /hidesBuy\(\{ productId: pidOf\(post\), saleStatus: \(post\.data as any\)\.saleStatus \}, mixed\.ids\)/);
	const entry = { id: 'a', rendered: { html: '<p>가</p>\n<p><a href="/go/1?u=x">나</a></p>', metadata: { headings: [] } } };
	assert.deepEqual(withoutBuyLinks(entry), { id: 'a', rendered: { html: '<p>가</p>\n', metadata: { headings: [] } } });
	assert.equal(withoutBuyLinks({ id: 'b' }).id, 'b', '완성된 본문이 없으면 그대로');
	assert.deepEqual(dropMixed([{ id: 'a' }, { id: '849380208198464' }, { id: 'b' }], IDS, (x) => x.id).map((x) => x.id), ['a', 'b']);
});

test('⑬ 집밥정식 글: 작업 메모와 새어 나온 제목 줄이 없고, 설명란은 본문에 있는 문장이다', () => {
	const p = post('misc-925535134898594-20261229');
	assert.doesNotMatch(p.raw, /제목 형식은|덮어쓰기 규칙|매일 급여하는 집에 맞는 구성/);
	assert.ok(p.get('description').length > 50 && p.body.includes(p.get('description')));
});
