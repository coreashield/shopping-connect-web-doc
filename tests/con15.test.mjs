// CON-15 (12/25) 비교 가이드의 "언제 적은 금액인지" 표시 정정. 실행: node --test tests/con15.test.mjs
//   DB·네트워크 없음. 레이아웃은 @astrojs/compiler 로 변환만 한다(전체 빌드 안 함).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from '@astrojs/compiler';
import { DATE_SITES, OPT33_SLUGS, WRITE_MIN, dateNoteOn, guideTextDate, lastPriceWriteDay } from '../src/lib/guide-text-date.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
/** 날짜마다 가격이 바뀐('c') 상품 수를 정해 만든 이력 */
const hist = (byDay) => {
	const items = {}; let i = 0;
	for (const [d, n, src = 'c'] of byDay) for (let k = 0; k < n; k++) items[`${++i}`] = [['2026-12-15', 100, 'b'], [d, 200, src]];
	return { items };
};
const H = hist([['2026-12-22', 69], ['2026-12-23', WRITE_MIN], ['2026-12-24', 4], ['2026-12-25', WRITE_MIN + 1]]);
// 실제 글 주소를 쓰지 않는다 — HOLD_SLUGS(조건 7)에 들어가도 이 시험이 깨지지 않게
const G = { slug: 'digital-시험용-가이드-20261111', category: '디지털/가전>청소기>유선청소기', pubDate: new Date('2026-11-11'), changed: true, writtenAt: '2026-11-11', loadedAt: '2026-12-25', history: H };

test('조건 1: 가격 날짜 = 가격 쓰기가 마지막으로 성공한 날. 실패한 날에는 앞으로 가지 않는다', () => {
	assert.equal(lastPriceWriteDay(H, '2026-12-25'), '2026-12-25');
	assert.equal(lastPriceWriteDay(H, '2026-12-24'), '2026-12-23', '12/24 는 쓰기 실패');
	assert.equal(lastPriceWriteDay(H, '2026-12-22'), null);
	assert.equal(lastPriceWriteDay(hist([['2026-12-23', WRITE_MIN - 1]]), '2026-12-25'), null);
	assert.equal(lastPriceWriteDay(hist([['2026-12-23', WRITE_MIN, 'b']]), '2026-12-25'), null, '새 상품 기준점은 세지 않는다');
	for (const bad of [null, undefined, {}, { items: {} }]) assert.equal(lastPriceWriteDay(bad, '2026-12-25'), null);
	assert.equal(lastPriceWriteDay(H, undefined), null);
	// 실제 이력 파일: 쓰기 기록(12/23 13,204건 · 12/24 0건 · 12/25 4,422건)과 맞는다
	const real = JSON.parse(read('src/data/price_history.json'));
	assert.equal(lastPriceWriteDay(real, '2026-12-23'), '2026-12-23');
	assert.equal(lastPriceWriteDay(real, '2026-12-24'), '2026-12-23');
	assert.equal(lastPriceWriteDay(real, '2026-12-25'), '2026-12-25');
	assert.equal(lastPriceWriteDay(real, '2026-12-27'), '2026-12-26', '12/27 도 쓰기 실패');
	assert.equal(lastPriceWriteDay(real, '2026-12-30'), '2026-12-30');
	assert.equal(lastPriceWriteDay(real, '2026-12-22'), null, '쓰기를 켜기 전');
});

test('조건 1: 네 자리 문구가 같은 날짜를 쓴다', () => {
	assert.deepEqual(guideTextDate({ ...G, loadedAt: '2026-12-24' }), {
		note: '※ 비교표와 카드의 가격·판매 상태는 12월 23일 기준입니다. 결론·추천 이유·본문·질문 답변의 금액과 가격 비교는 글을 쓴 2026년 11월 11일에 적은 값이라 지금과 다를 수 있습니다.',
		pick: '12월 23일 기준 ',
		table: '가격은 12월 23일 판매처 표시 기준',
		basis: '비교표와 카드에서 판매 중인 상품의 가격은 12월 23일 네이버 쇼핑 판매처 표시를 옮긴 것이고, 평점·리뷰 수와 글 속 금액은 글을 쓴 2026년 11월 11일에 적은 값입니다. 이후 바뀔 수 있습니다. 배송비·할인·옵션가는 판매처 페이지에서 확인하세요.',
	});
});

test('조건 1: 성공한 날을 모르면 추천 카드에 날짜가 없고 나머지는 "불러온 값"', () => {
	const d = guideTextDate({ ...G, history: { items: {} } });
	assert.equal(d.pick, '');
	for (const s of [d.note, d.table, d.basis]) { assert.match(s, /12월 25일에 불러온 값/); assert.doesNotMatch(s, /12월 25일 (?:기준|판매처|네이버)/); }
});

test('조건 2: 글 속 금액·평점은 "글을 쓴 날에 적은 값", 날짜는 원본 priceCheckedAt', () => {
	const d = guideTextDate(G);
	for (const s of [d.note, d.basis]) { assert.match(s, /글을 쓴 2026년 11월 11일에 적은 값/); assert.doesNotMatch(s, /11월 11일 기준|최신/); }
	for (const bad of [undefined, '', '2026.11.11', '없음']) assert.equal(guideTextDate({ ...G, writtenAt: bad }), null);
	assert.match(read('src/layouts/GuidePost.astro'), /writtenAt: rawChecked, loadedAt: priceCheckedAt/);
	assert.match(read('src/layouts/GuidePost.astro'), /priceCheckedAt: rawChecked, moreGuides/, 'rawChecked = 머리말 값');
});

test('조건 3: 대상 밖은 null — 다른 사이트·바뀌지 않은 글·OPT-33 24편(대소문자 무관)', () => {
	assert.deepEqual(DATE_SITES, ['digital']);
	assert.ok(guideTextDate(G));
	assert.equal(guideTextDate({ ...G, changed: false }), null);
	for (const category of ['식품>과자', '생활/건강>생활용품', '패션의류>니트', '출산/육아>완구', '스포츠/레저>요가']) assert.equal(guideTextDate({ ...G, category }), null, category);
	assert.equal(OPT33_SLUGS.length, 24); assert.equal(new Set(OPT33_SLUGS).size, 24);
	const files = new Map(fs.readdirSync(new URL('../src/content/guides', import.meta.url)).map((f) => [f.replace(/\.mdx?$/, '').normalize('NFC').toLowerCase(), f.replace(/\.mdx?$/, '')]));
	for (const s of OPT33_SLUGS) {
		assert.equal(s, s.toLowerCase());
		assert.ok(files.has(s), `글 원본 없음: ${s}`);
		for (const v of [s, files.get(s), s.toUpperCase(), s.normalize('NFD')]) assert.equal(dateNoteOn(v, G.category, G.pubDate), false, v);
		assert.equal(guideTextDate({ ...G, slug: files.get(s) }), null);
	}
});

test('GuidePost: 여행·옛 틀은 부르지 않고, 대상이 아니면 전과 같은 문구, 컴파일 오류 0', async () => {
	const s = read('src/layouts/GuidePost.astro');
	assert.match(s, /const dated = isNew && !isTravel \? guideTextDate\(/);
	assert.match(s, /\{dated \? <p class="price-note">\{dated\.note\}<\/p> : !hidePrice && gp\.changed && <p class="price-note">/);
	assert.match(s, /\$\{dated && p\.priceChanged \? dated\.pick : ''\}\$\{p\.price\.toLocaleString/);
	assert.match(s, /\$\{dated \? dated\.table : `가격은 \$\{checkedLabel\} 판매처 표시 기준`\}\(배송비 별도일 수 있음\)/);
	assert.match(s, /dated \? dated\.basis : `가격·평점·리뷰 수는 \$\{checkedLabel\} 네이버 쇼핑 판매처 표시를 옮긴 것이며/);
	const head = s.slice(s.indexOf('<head>'), s.indexOf('</head>'));
	assert.doesNotMatch(head, /\bdated\b/, 'head 는 바꾸지 않는다');
	assert.equal((await transform(s, { filename: 'GuidePost.astro' })).diagnostics.filter((d) => d.severity === 1).length, 0);
});
