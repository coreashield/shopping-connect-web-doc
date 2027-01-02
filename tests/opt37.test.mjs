// OPT-37 1부 DB 판매 종료 글의 검색 설명·구조화 데이터에서 가격과 "재고 있음" 빼기. 실행: node --test tests/opt37.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { transform } from '@astrojs/compiler';
import { answerParagraph, offAnswer, revivedAnswer } from '../src/lib/summary.ts';
import { withOffHead } from '../src/lib/off-head.mjs';
import { offRescue } from '../src/lib/off-rescue.mjs';
import { descriptionFor } from '../src/lib/desc-table.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const LAYOUT = 'src/layouts/BlogPost.astro', PAGE = 'src/pages/blog/[...slug].astro';
const split = JSON.parse(read('src/data/inc01_compare_top.json'));
const src = read(LAYOUT);
// 레이아웃에 적힌 줄을 그대로 떼어 실행한다 — 시험용 복사본이 실제 코드와 어긋나지 않게
const cut = (from, to) => { const a = src.indexOf(`\n${from}`), b = src.indexOf(to, a); assert.ok(a > 0 && b > a, from); return src.slice(a + 1, b + to.length); };
const CODE = [
	cut('const description =', ';\n'), cut('const offHead =', ';\n'), cut('const answer =', ';\n'), cut('const screenAnswer =', ';\n'), cut('const fmtWon =', ';\n'), cut('const discontinued =', ';\n'),
	cut('const productLd =', '\n};\n'), cut('const shownRating =', ';\n'), cut('const priceDate =', ';\n'), cut('const priceDateLabel =', ';\n'), cut('const metaDescription =', ': description;\n'),
].join('');
const run = new Function('answerParagraph', 'offAnswer', 'revivedAnswer', 'priceValidUntil', 'Astro', 'CURRENT_SUB', 'heroSrc', 'p',
	`const { title, description: rawDescription, summary, pubDate, updatedDate, comparison = null, offRescue = null, revived = false, affiliateUrl, productStore, rating, reviewCount, priceCheckedAt, saleStatus, productName, productPrice } = p;\n${stripTypeScriptTypes(CODE)}\nreturn { answer, screenAnswer, metaDescription, productLd };`);
const ASTRO = { url: new URL('https://x.test/blog/a/'), site: new URL('https://x.test') };
const draw = (p, site = null) => run(answerParagraph, offAnswer, revivedAnswer, () => '2027-02-01', ASTRO, site ? { slug: site } : null, undefined, p);

const RESCUE = { href: '/guide/g/', label: '이 상품은 판매 종료', notice: null };
const post = { title: '제목', description: '36cm 규격으로 기내 반입이 된다.', summary: '기내용 캐리어다.', productName: '캐리어', productPrice: 413000, productStore: 'RAWROW', affiliateUrl: 'https://naver.me/abc', rating: 4.7, reviewCount: 120, priceCheckedAt: '2026-09-04', pubDate: new Date('2026-07-13'), comparison: { sentence: '같은 캐리어 18개 중 3번째다.' } };
const ON = { ...RESCUE, offHead: true };

test('OPT-37 대상 글: 설명에 가격·평점 없음, offers 없음, 요약은 판매 종료와 지난 가격·날짜', () => {
	for (const site of [null, 'food', 'style', 'family', 'life']) {
		const r = draw({ ...post, offRescue: ON }, site);
		assert.equal(r.metaDescription, '36cm 규격으로 기내 반입이 된다.');
		assert.deepEqual(r.productLd, { '@context': 'https://schema.org', '@type': 'Product', name: '캐리어', description: '36cm 규격으로 기내 반입이 된다.' });
		assert.equal(r.answer, '기내용 캐리어다. 지금은 판매가 종료된 상품이다. 마지막으로 확인한 판매가는 413,000원이다(2026년 9월 4일 기준).');
		assert.equal(r.screenAnswer, r.answer, '화면 한 줄 정리와 구조화 데이터 요약이 같다');
	}
	// 가격 확인일이 없으면 "확인한"이라고 쓰지 않는다. 가격·요약이 없으면 그 문장을 비운다
	assert.equal(draw({ ...post, priceCheckedAt: undefined, offRescue: ON }).answer, '기내용 캐리어다. 지금은 판매가 종료된 상품이다. 이 글에 적힌 판매가는 413,000원이다(2026년 7월 13일 기준).');
	assert.equal(draw({ ...post, summary: undefined, productPrice: undefined, offRescue: ON }).answer, '지금은 판매가 종료된 상품이다.');
});

test('OPT-37 대상이 아닌 글: 판매 중·보류(표시 없는 종료 글)·머리말 종료·되살림은 예전 값 그대로', () => {
	// Offer 는 이 업무가 걸린 칸(가격·재고·가격 유효일)만 본다 — 뒤 PR 이 다른 칸을 고쳐도 깨지지 않게
	const offer = ({ productLd: { offers: o } }) => [o.price, o.availability.split('/').pop(), o.priceValidUntil];
	for (const offRescue of [null, RESCUE]) {
		const r = draw({ ...post, offRescue });
		assert.equal(r.metaDescription, '413,000원(9월 4일 기준) · 평점 4.7. 36cm 규격으로 기내 반입이 된다.');
		assert.deepEqual(offer(r), [413000, 'InStock', '2027-02-01']);
		assert.equal(r.answer, '기내용 캐리어다. 2026년 9월 기준 RAWROW 판매가는 413,000원이고 구매자 평점은 5점 만점에 4.7점(리뷰 120개)이다. 같은 캐리어 18개 중 3번째다.');
	}
	assert.equal(draw(post, 'food').answer, '기내용 캐리어다. 같은 캐리어 18개 중 3번째다. RAWROW 판매가는 413,000원이고 구매자 평점은 5점 만점에 4.7점(리뷰 120개)이다. 이 가격은 2026년 9월 4일 기준이다.', 'food 낡은 가격 문장(OPT-06)');
	const gone = draw({ ...post, saleStatus: 'discontinued' }), back = draw({ ...post, saleStatus: 'discontinued', revived: true });
	assert.equal(gone.metaDescription, '36cm 규격으로 기내 반입이 된다.');
	assert.deepEqual(offer(gone), [413000, 'Discontinued', undefined]);
	assert.match(gone.answer, /판매처 상품 페이지가 삭제되어/);
	assert.deepEqual([back.answer, back.productLd], [gone.answer, gone.productLd]);
	assert.match(back.screenAnswer, /현재 판매 중인 상품이며/);
});

test('OPT-37 켜는 조건: 대체 링크가 있는 글만, digital·food 전체와 INCA-01 시험군·비교군은 보류', () => {
	const at = (o = {}) => withOffHead(RESCUE, { id: 'misc-1-20261201', site: null, split, ...o });
	for (const site of [null, 'style', 'family', 'life']) assert.deepEqual(at({ site }), ON, String(site));
	for (const site of ['digital', 'food']) assert.equal(at({ site }), RESCUE, site);   // food 는 1/27(CONV-02 판정 뒤)에 위 줄로 옮긴다
	assert.ok(split.test.length > 0 && split.control.length > 0);
	for (const id of [...split.test, ...split.control]) assert.equal(at({ id }), RESCUE, id);
	assert.equal(withOffHead(null, { id: 'misc-1-20261201', site: null, split }), null, '판매 중·머리말 종료 글');
	assert.deepEqual(RESCUE, { href: '/guide/g/', label: '이 상품은 판매 종료', notice: null }, '원래 값을 고치지 않는다');
});

test('OPT-37 표 기호가 남은 종료 글(OPT-36 과 겹침): 표 기호와 가격이 둘 다 빠진다', () => {
	const description = descriptionFor('36cm 규격으로 기내 반입이 된다. | 항목 | 내용 |', { id: 'misc-1-20261201', site: null, split });
	assert.equal(draw({ ...post, description, offRescue: ON }).metaDescription, '36cm 규격으로 기내 반입이 된다.');
});

test('OPT-37 실제 종료 글 전체: 대상은 가격·재고가 없고, 보류 글은 표시 없는 종료 글과 같다', (t) => {
	const off = new Set(JSON.parse(read('src/data/off_products.json')).map(String));
	const dir = new URL('../src/content/blog/', import.meta.url), held = new Set([...split.test, ...split.control]);
	let on = 0, kept = 0;
	for (const f of fs.readdirSync(dir).filter((x) => /\.mdx?$/.test(x))) {
		const fm = fs.readFileSync(new URL(encodeURIComponent(f), dir), 'utf8').replace(/\r\n/g, '\n').split(/^---$/m)[1] || '';
		const get = (k) => { const v = fm.match(new RegExp(`^${k}:\\s*(.*)$`, 'm'))?.[1]; return v?.startsWith('"') ? JSON.parse(v) : v; };
		const id = f.replace(/\.mdx?$/, ''), pid = get('productId') ?? id.match(/-(\d{6,})-\d{8}$/)?.[1];
		const base = offRescue({ productId: pid, saleStatus: get('saleStatus'), guideLink: null, off });
		if (!base) continue;
		const site = { '디지털/가전': 'digital', 식품: 'food' }[String(get('category')).split('>')[0].trim()] ?? null;   // 사이트 전체가 보류인 두 곳만 가른다
		const offRescueProp = withOffHead(base, { id, site, split });
		const num = (k) => Number(get(k)) || undefined;
		const p = { title: get('title'), description: get('description'), summary: get('summary'), productName: get('productName'), productPrice: num('productPrice'), productStore: get('productStore'), affiliateUrl: get('affiliateUrl'), rating: num('rating'), reviewCount: num('reviewCount'), priceCheckedAt: get('priceCheckedAt'), pubDate: new Date(get('pubDate')), updatedDate: get('updatedDate') ? new Date(get('updatedDate')) : undefined, comparison: { sentence: '가격 순위 문장.' } };
		const r = draw({ ...p, offRescue: offRescueProp }, site);
		if (site || held.has(id)) {
			kept++;
			assert.deepEqual(r, draw({ ...p, offRescue: null }, site), `보류 ${id}`);
			continue;
		}
		on++;
		assert.ok(r.metaDescription && !/^[\d,]+원/.test(r.metaDescription), `${id}: ${r.metaDescription}`);
		assert.ok(!('offers' in r.productLd) && !JSON.stringify(r.productLd).includes('InStock'), id);
		assert.match(r.answer, /지금은 판매가 종료된 상품이다\./, id);
		assert.doesNotMatch(r.answer, /기준 [^.]* 판매가는 [\d,]+원이[고다]|구매자 평점은|가격 순위 문장|undefined|NaN/, id);
	}
	t.diagnostic(`대상 ${on}편 · 보류 ${kept}편`);   // 종료 목록이 매일 바뀌므로 편수는 고정하지 않는다
	assert.ok(on > 0 && kept > 0);
});

test('OPT-37 글 화면: 표시를 대체 링크에 실어 넘기고, 컴파일 오류 0', async () => {
	// site 에 null 을 넘기면 digital·food 보류가 풀린다
	assert.match(read(PAGE), /const rescue = withOffHead\(offRescue\(\{.*\}\), \{ id: post\.id, site: CURRENT_SUB\?\.slug \?\? null, split: inc01Split \}\);/);
	assert.match(read(PAGE), / offRescue=\{rescue\} /);
	for (const f of [LAYOUT, PAGE]) {
		const r = await transform(read(f), { filename: f });
		assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0, f);
	}
});
