// TRV-03 여행 비교 글 자동 켜기·끄기와 공개 글 보완. 실행: node --test tests/trv03.test.mjs (빌드·네트워크 없음)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { fixTravelClaims, markEndedLines } from '../src/lib/travel-claims.mjs';
import { applyGuidePrices, endedOnly } from '../src/lib/guide-prices.mjs';
import { withDailyStatus, travelCompareNoindex, onSaleCount, ENDED_TRIPS } from '../src/lib/travel-compare.mjs';
import { travelNoindexPaths } from '../src/lib/travel-noindex.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DIR = path.join(ROOT, 'src/content/travel-guides');
const POSTS = fs.readdirSync(DIR).filter((f) => f.endsWith('.md')).map((f) => {
	const s = fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r/g, '');
	const json = (k) => JSON.parse(s.match(new RegExp(`^${k}: (.*)$`, 'm'))[1]);
	return { slug: f.slice(0, -3), s, products: json('products'), picks: json('picks'), verdict: json('verdict'), faq: json('faq') };
});
const off = (...ids) => Object.fromEntries(ids.map((id) => [id, { status: 'OFF', checkedAt: '2026-12-31' }]));
/** GuidePost 와 같은 순서: 판매 상태 덮어쓰기 → 결론·추천 확인 */
const view = (g, prices) => {
	const gp = applyGuidePrices({ products: withDailyStatus(g.products, prices), picks: g.picks }, prices);
	return { products: gp.products, live: gp.products.filter((p) => !p.discontinued), ...fixTravelClaims({ products: gp.products, picks: gp.picks, verdict: g.verdict }) };
};
const sentence = (v, head) => v.split(/(?<=다\.)\s+/).find((x) => x.startsWith(head));

test('판매 상태 덮어쓰기: OFF·BLOCKED 만 끄고, 파일에서 빠지면 글에 적힌 그대로', () => {
	const g = [{ productId: '1', status: 'ON' }, { productId: '2', status: 'ON' }, { productId: '3' }, { productId: '4', status: 'OFF' }];
	const before = structuredClone(g);
	const r = withDailyStatus(g, { 1: { status: 'OFF' }, 2: { status: 'BLOCKED' }, 3: { status: 'ON', price: 100 }, 4: { status: 'ON' } });
	assert.deepEqual(r.map((p) => p.status), ['OFF', 'OFF', undefined, 'OFF']);
	assert.deepEqual(g, before);
	assert.deepEqual(withDailyStatus(g, {}), before);
	assert.equal(onSaleCount(r), 1);
	assert.deepEqual(endedOnly({ 1: { status: 'ON', price: 5, checkedAt: 'd' }, 2: { status: 'OFF', price: 5, checkedAt: 'd' }, 3: { status: 'BLOCKED', checkedAt: 'd' } }), { 2: { status: 'OFF', checkedAt: 'd' }, 3: { status: 'BLOCKED', checkedAt: 'd' } });
});

test('모든 글 × 상품 하나씩 끄기: 결론·추천은 살 수 있는 상품만 말하고, 다시 켜면 원래 글자로 돌아온다', () => {
	assert.ok(POSTS.length >= 14);
	for (const g of POSTS) {
		const on = view(g, {});
		assert.equal(on.verdict, g.verdict, g.slug); assert.deepEqual(on.picks, g.picks, g.slug);
		for (const [i, dead] of g.products.entries()) {
			for (const status of ['OFF', 'BLOCKED']) {
				const where = `${g.slug} ${i + 1}번 ${status}`;
				const r = view(g, { [dead.productId]: { status, checkedAt: '2026-12-31' } });
				const max = Math.max(...r.live.map((p) => p.reviewCount ?? 0));
				// 끝난 상품의 리뷰 수도 화면에 남는다 → 범위 없이 "가장 많은"이라고 적으려면 화면에 나온 모든 상품 가운데 가장 많아야 한다
				const plain = sentence(r.verdict, '리뷰가 가장 많은 상품은 ');
				const top = plain ?? sentence(r.verdict, '지금 판매 중인 상품 가운데 리뷰가 가장 많은 것은 ');
				if (plain) assert.equal(max, Math.max(...r.products.map((p) => p.reviewCount ?? 0)), `${where}: ${plain}`);
				assert.ok(r.live.some((p) => p.reviewCount === max && top.includes(p.store) && top.includes(`리뷰 ${max.toLocaleString('ko-KR')}개`)), `${where}: ${top}`);
				const alt = sentence(r.verdict, '다른 선택지로는 ');
				if (alt) assert.ok(r.live.some((p) => p.reviewCount !== max && alt.includes(p.store) && alt.includes(`리뷰 ${p.reviewCount.toLocaleString('ko-KR')}개`)), `${where}: ${alt}`);
				const ids = r.picks.map((k) => k.productId);
				assert.ok(ids.every((id) => r.live.some((p) => p.productId === id)), where);
				assert.equal(new Set(ids).size, ids.length, where);
				assert.equal(r.live.find((p) => p.productId === ids[0]).reviewCount, max, `${where}: 첫 추천이 리뷰 최다`);
				assert.equal(r.picks[0].label, plain ? '리뷰가 가장 많은 상품' : '판매 중인 상품 중 리뷰 최다', where);
				assert.ok(r.picks.slice(1).every((k) => !/리뷰가 가장 많은|리뷰 최다/.test(k.label)), where);
				// '다른 판매처'라고 적힌 카드와 '다른 선택지' 문장은 정말 다른 판매처여야 한다(다른 판매처 상품이 남아 있을 때)
				const first = r.live.find((p) => p.productId === ids[0]).store;
				for (const k of r.picks) if (k.label === '다른 판매처의 선택지') assert.notEqual(r.live.find((p) => p.productId === k.productId).store, first, `${where}: ${k.label}`);
				const swapped = top !== sentence(g.verdict, '리뷰가 가장 많은 상품은 ');
				if (alt && swapped && r.live.some((p) => p.store !== first)) assert.ok(!alt.includes(`${first}의 `), `${where}: ${alt}`);
			}
		}
	}
});

test('하나만 남으면 "가장 많은" 대신 살 수 있는 상품이 하나라고 적는다', () => {
	for (const g of POSTS) for (const [i, keep] of g.products.entries()) {
		const r = view(g, off(...g.products.filter((p) => p !== keep).map((p) => p.productId)));
		assert.deepEqual([r.live.length, r.picks.length, r.picks[0].productId], [1, 1, keep.productId], `${g.slug} ${i + 1}번`);
		const most = keep.reviewCount === Math.max(...g.products.map((p) => p.reviewCount));
		assert.equal(r.picks[0].label, most ? '리뷰가 가장 많은 상품' : '지금 살 수 있는 상품', g.slug);
		const text = `${keep.store}의 상품(리뷰 ${keep.reviewCount.toLocaleString('ko-KR')}개, ${keep.rating != null ? `평점 ${keep.rating}` : '평점 미표시'})`;
		assert.ok(r.verdict.startsWith(most ? '리뷰가 가장 많은 상품은 ' : `지금 살 수 있는 상품은 ${text} 하나다.`), `${g.slug}: ${r.verdict}`);
		assert.ok(!/다른 선택지|가운데/.test(r.verdict), g.slug);
	}
});

test('모든 상품이 끝나면 끝난 상품을 추천하지 않는다', () => {
	const g = POSTS[0]; const r = view(g, off(...g.products.map((p) => p.productId)));
	assert.equal(r.live.length, 0); assert.deepEqual(r.picks, []); assert.equal(r.verdict, '비교한 상품은 모두 판매 종료됐다.');
	assert.equal(travelCompareNoindex(withDailyStatus(g.products, off(...g.products.map((p) => p.productId)))), true);
});

test('본문 줄: 순서와 판매처가 모두 맞는 줄에만 (판매 종료), 끝난 상품이 없으면 글자 그대로', () => {
	const html = '<ul>\n<li><strong>가</strong> · 리뷰 1개</li>\n<li><strong>나</strong> · 리뷰 2개</li>\n</ul><ul><li>승선 수속: 확인한다.</li></ul>';
	const p = (a, b) => [{ store: '가', status: a }, { store: '나', status: b }];
	assert.equal(markEndedLines(html, p('ON', 'ON')), html);
	assert.equal(markEndedLines(html, p('ON', 'OFF')), html.replace('리뷰 2개</li>', '리뷰 2개 (판매 종료)</li>'));
	assert.equal(markEndedLines(html, [{ store: '다', status: 'OFF' }, { store: '나', status: 'ON' }]), html);
	// 생성기가 쓰는 본문이 정말 상품 순서대로 한 줄씩인지(아니면 표시가 붙지 않는다)
	for (const g of POSTS) assert.deepEqual([...g.s.matchAll(/^- \*\*(.+?)\*\*/gm)].map((m) => m[1]), g.products.map((x) => x.store), g.slug);
});

test('매일 자료: 가이드는 전부, 여행 글은 꺼진 상품만 가격 없이 싣고, 여행 쪽을 덜 읽으면 여행 줄만 어제 것을 쓴다', async () => {
	const tmp = fs.mkdtempSync(path.join(ROOT, '.trv03-'));
	const DB = { 11: ['ON', 1000], 12: ['OFF', 2000], 21: ['ON', 3000], 22: ['OFF', 4000], 23: ['BLOCKED', 5000] };
	let hide = [];
	const srv = http.createServer((q, r) => {
		const ids = decodeURIComponent(q.url).match(/in\.\((.*)\)/)[1].split(',');
		r.end(JSON.stringify(ids.filter((id) => DB[id] && !hide.includes(id)).map((id) => ({ product_id: id, price_numeric: DB[id][1], status: DB[id][0], channel: 'naver_brand_connect' }))));
	});
	await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
	const run = () => new Promise((ok) => execFile(process.execPath, [path.join(tmp, 'scripts/build_guide_prices.mjs')], { env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${srv.address().port}`, SUPABASE_SERVICE_KEY: 'x' } }, (e, out, err) => ok({ code: e ? e.code : 0, out, err })));
	try {
		for (const d of ['scripts', 'src/lib', 'src/data', 'src/content/guides', 'src/content/travel-guides']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
		for (const f of ['scripts/build_guide_prices.mjs', 'src/lib/guide-prices.mjs']) fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
		const md = (...ids) => `---\nproducts: ${JSON.stringify(ids.map((productId) => ({ productId, price: 1 })))}\npicks: []\n---\n`;
		fs.writeFileSync(path.join(tmp, 'src/content/guides/a.md'), md('11', '12'));
		fs.writeFileSync(path.join(tmp, 'src/content/travel-guides/b.md'), md('21', '22', '23', '11'));
		const file = path.join(tmp, 'src/data/guide_prices.json');
		const r = await run(); assert.equal(r.code, 0, r.err);
		const out = JSON.parse(fs.readFileSync(file, 'utf8'));
		assert.deepEqual(Object.keys(out), ['11', '12', '22', '23']);
		assert.equal(out[11].price, 1000); assert.equal(out[12].status, 'OFF');
		assert.deepEqual([out[22].status, out[23].status, 'price' in out[22], 'price' in out[23]], ['OFF', 'BLOCKED', false, false]);
		DB[22][0] = 'ON'; await run();                                   // 다시 켜짐 → 줄이 빠진다
		assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))), ['11', '12', '23']);
		hide = ['21', '22', '23']; DB[11][1] = 1500; DB[23][0] = 'ON';   // 여행 상품만 못 읽음 → 23 은 어제 꺼짐 그대로, 가이드 11 은 새 가격
		const half = await run(); assert.equal(half.code, 0, half.err); assert.match(half.err, /여행 줄은 어제 것/);
		const kept = fs.readFileSync(file, 'utf8'); const mixed = JSON.parse(kept);
		assert.deepEqual([Object.keys(mixed), mixed[11].price, mixed[23].status], [['11', '12', '23'], 1500, 'BLOCKED']);
		hide = ['11', '12'];
		const bad = await run(); assert.equal(bad.code, 2, bad.out); assert.equal(fs.readFileSync(file, 'utf8'), kept);
	} finally { srv.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('noindex 주소: 끝난 옛 글 2편 + 살 수 있는 상품이 없는 비교 글. 사이트맵 두 곳·목록·llms.txt 에서도 빠진다', (t) => {
	assert.deepEqual([...ENDED_TRIPS].sort(), ['khaolak-phuket-honeymoon-6n8d', 'mongolia-ulaanbaatar-4n5d']);
	for (const id of ENDED_TRIPS) assert.match(read(`src/content/travel/${id}.md`), /^status: "sold_out"/m, id);
	const now = travelNoindexPaths(ROOT);
	for (const id of ENDED_TRIPS) assert.ok(now.has(`/travel/${id}/`));
	// 판매가 끝났어도 네이버 노출이 남은 글(천저우·시칠리아·스페인)은 색인에 둔다
	for (const x of ['/travel/', ...fs.readdirSync(path.join(ROOT, 'src/content/travel')).map((f) => f.slice(0, -3)).filter((id) => !ENDED_TRIPS.has(id)).map((id) => `/travel/${id}/`)]) assert.ok(!now.has(x), x);
	assert.ok(fs.existsSync(path.join(ROOT, 'src/content/travel/china-chenzhou-5d.md')));
	const tmp = fs.mkdtempSync(path.join(ROOT, '.trv03-'));
	try {
		fs.mkdirSync(path.join(tmp, 'src/content/travel-guides'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'src/data'), { recursive: true });
		fs.writeFileSync(path.join(tmp, 'src/data/guide_prices.json'), JSON.stringify(off('1', '2')));
		const warned = t.mock.method(console, 'warn', () => {});
		const md = (ids) => `---\r\ntitle: "x"\r\nproducts: ${JSON.stringify(ids.map((productId) => ({ productId, status: 'ON' })))}\r\n---\r\n본문`;
		fs.writeFileSync(path.join(tmp, 'src/content/travel-guides/none.md'), md(['1', '2']));
		fs.writeFileSync(path.join(tmp, 'src/content/travel-guides/few.md'), md(['1', '2', '3', '4']));
		fs.writeFileSync(path.join(tmp, 'src/content/travel-guides/enough.md'), md(['1', '3', '4', '5']));
		fs.writeFileSync(path.join(tmp, 'src/content/travel-guides/odd.md'), '---\nproducts:\n  - productId: "1"\n---\n');   // 다른 꼴이어도 빌드를 막지 않는다
		assert.deepEqual([...travelNoindexPaths(tmp)].filter((x) => x.includes('/compare/')), ['/travel/compare/none/']);
		// 1~2개 남은 글은 색인에 두고, 이름만 빌드 로그에 남긴다
		assert.deepEqual(warned.mock.calls.map((c) => c.arguments[0]), ['⚠ [travel] 판매 중 상품이 3개 미만인 비교 글: few 2개, none 0개 → 상품 보강 필요']);
	} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
	assert.match(read('astro.config.mjs'), /&& !TRAVEL_NOINDEX\.has\(new URL\(page\)\.pathname\)/);
	assert.match(read('astro.config.mjs'), /const TRAVEL_NOINDEX = travelNoindexPaths\(path\.dirname\(fileURLToPath\(import\.meta\.url\)\)\);/);
	assert.match(read('src/layouts/TravelPost.astro'), /<BaseHead [^>]*noindex=\{ENDED_TRIPS\.has\(slug\)\} ads=\{false\} \/>/);
	assert.match(read('src/pages/sitemap-google.xml.ts'), /if \(!ENDED_TRIPS\.has\(t\.id\)\) add\(`\/travel\/\$\{t\.id\}\/`\)/);
	for (const f of ['src/pages/llms.txt.ts', 'src/pages/travel/index.astro']) assert.match(read(f), /\(await getTravel\(\)\)\.filter\(\(t\) => !ENDED_TRIPS\.has\(t\.id\)\)/, f);
});

test('화면 연결: 목록·noindex 는 오늘 판매 상태로 세고, 본문 줄 표시는 비교 글에만 붙는다', async () => {
	assert.match(read('src/lib/site.ts'), /getCollection\('travel-guides'\);[\s\S]{0,260}withDailyStatus\(g\.data\.products, guidePrices as any\)/);
	const page = read('src/pages/travel/compare/[...slug].astro');
	assert.match(page, /isTravel=\{true\}><EndedLines products=\{guide\.data\.products\}><Content \/><\/EndedLines><\/GuidePost>/);
	assert.match(read('src/components/EndedLines.astro'), /const html = markEndedLines\(await Astro\.slots\.render\('default'\), Astro\.props\.products\);\s*---\s*<Fragment set:html=\{html\} \/>/);
	assert.match(read('src/pages/travel/index.astro'), /const on = g\.data\.products\.filter\(\(p: any\) => p\.status !== 'OFF'\);[\s\S]{0,700}count: on\.length,[\s\S]*판매 중 상품 \{c\.count\}개 · /);
	assert.equal(fs.readdirSync(path.join(ROOT, 'src/pages/guide')).some((f) => read(`src/pages/guide/${f}`).includes('EndedLines')), false);
	for (const f of ['src/components/EndedLines.astro', 'src/pages/travel/index.astro', 'src/pages/travel/compare/[...slug].astro']) {
		assert.equal((await transform(read(f), { filename: f })).diagnostics.filter((d) => d.severity === 1).length, 0, f);
	}
});

test('/travel/ 제목: 실제 클릭이 온 "해외 패키지여행"을 제목과 설명에 남기고, 국내 글이 들어오면 저절로 국내외', () => {
	const s = read('src/pages/travel/index.astro');
	assert.match(s, /const scope = guideCards\.some\(\(c\) => c\.domestic\) \? '국내·해외' : '해외';/);
	assert.match(s, /domestic: \/국내\/\.test\(g\.data\.category \?\? ''\)/);
	const made = (name, v) => new Function(...Object.keys(v), `return ${s.match(new RegExp(`const ${name} = (\`.*\`);`))[1]}`)(...Object.values(v));
	const v = { trips: Array(4), openTrips: 1, guideCards: Array(14), scope: '해외' };
	assert.equal(made('title', v), '해외 패키지여행·투어 상품 비교 가이드');
	assert.equal(made('title', { ...v, scope: '국내·해외' }), '해외 패키지여행·국내외 투어 상품 비교 가이드');
	assert.match(made('description', v), /^해외 패키지여행 4개\(출발일이 남은 상품 1개\)와 해외 투어·배편 비교 가이드 14편을 모았다\./);
	assert.doesNotMatch(s, /몽골 4박5일|선 가격·출발일 비교/);   // 사라진 상품을 말하던 옛 요약
});

test('공개 글: 배편 글에 투어 문구가 없고, 상품명에 없는 말을 코스로 적지 않는다', () => {
	const ferry = POSTS.filter((g) => /배편/.test(g.s.match(/^query: (.*)$/m)[1]));
	assert.ok(ferry.length >= 2);
	for (const g of ferry) {
		assert.doesNotMatch(g.s, /같은 지역 투어|집합 시간|입장료|경유: /, g.slug);
		for (const w of ['승선 수속', '유류할증료', '편도 값인지 왕복 값인지', '결항·취소 규정']) assert.ok(g.s.includes(w), `${g.slug} ${w}`);
		assert.equal(g.faq.length, 3);
	}
	const osaka = POSTS.find((g) => g.slug === 'busan-ferry-tsushima-osaka');
	assert.match(osaka.s, /^title: "부산–대마도 배편 비교"$/m);
	assert.doesNotMatch(osaka.s.replace(/busan-ferry-tsushima-osaka/g, ''), /오사카/);   // 오사카 배편 상품은 0개
	for (const g of POSTS) {
		const lines = g.s.match(/^- \*\*.*$/gm);
		for (const [i, p] of g.products.entries()) {
			const said = lines[i].split('상품명 표기: ')[1] ?? '상품 페이지 확인';   // 코스를 못 뽑은 상품은 본문에 표기 칸이 없다
			assert.equal(said, p.spec.replace(/ \/ /g, ' · '), `${g.slug} ${i + 1}`);   // 표와 본문이 같은 말
			if (/왕복/.test(p.name) && /편도/.test(p.name)) assert.match(p.spec, /편도·왕복/, `${g.slug} ${p.name}`);
			for (const [, w] of p.name.matchAll(/([가-힣]+?)\s?[불미]포함/g)) assert.doesNotMatch(p.spec.replace(`${w} 불포함`, ''), new RegExp(w), `${g.slug} ${p.name}`);
			assert.doesNotMatch(p.spec, /경유: \d박/, `${g.slug} ${p.name}`);
		}
	}
});
