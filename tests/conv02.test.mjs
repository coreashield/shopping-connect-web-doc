// CONV-02 (2026-12-28) 상품 글(BlogPost) 전환 보강:
//   ① 판매 종료 글 첫 화면 대안 카드  ② "사도 되는 이유" 구매 버튼 승격  ③ 모바일 고정 바 신뢰 줄·문구  ④ 비교표 DB 판매 종료 행 "판매 종료".
//   실행: node --test tests/conv02.test.mjs — 정적 검사 + 순수 함수 + @astrojs/compiler 변환. 빌드·네트워크 없음.
//   "되돌림 검사": 지금 파일에서 CONV-02 가 넣은 부분만 기계적으로 되돌리면 CONV-02 직전 main 파일과 한 글자도 다르지 않아야 한다
//   → head·JSON-LD·관련 글(REV-02)·비교표 위치(INCA-01)를 포함해 그 밖의 줄은 안 바뀌었다는 증거.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { offAltCards, OFF_ALT_TITLE, OFF_ALT_MAX, STICKY_LABEL, shortCount, stickyTrust } from '../src/lib/blog-conv.mjs';
import { isDbOff } from '../src/lib/off-rescue.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const BLOG = read('src/layouts/BlogPost.astro');
const TABLE = read('src/components/CompareTable.astro');
const PAGE = read('src/pages/blog/[...slug].astro');
const COMPARE = read('src/lib/compare.ts');

// 고정값: CONV-02 직전 main(b7110af74)의 파일(줄끝 LF). 이 파일들을 일부러 바꾸는 뒤 PR 은 되돌림 함수·고정값을 같이 고친다.
const BASE = {
	blogFile: '0f52dd98b261796acb1c980e7f656ec4b58c345fcaa310d9c60db77dd8d922c6',
	tableFile: '6279fc4f0e3a03dc76c0090220198339a3c041148027e950b7ff31aedb10aeb6',
	pageFile: '449747eb5b8451ef0652aebde718260d4eb08b08dcab8a6c9f202b2f1e143f94',
	compareTs: 'bd14ed00fe661dfb6ff45c59c8a04f59fadb545b0da72b92beeedf9eff9910e6',
	blogHeadCompiled: 'd0b5840c8b688590e281ba013616617b3910f896c199ad14f1aaff37755cc0a6', // 컴파일된 템플릿의 <head>…</head>
	blogScope: 'trqrts2m', // filename 'BlogPost.astro' 로 변환했을 때 스타일 범위
	blogCss: 'cadcada592f9d5bd9337fecc166f968fbb6c7fc8aefbc50250e62df4e701b197',
	tableScope: 'nhrfqksk',
	tableCss: 'c35c728a75e06f878c0d02090f96be91701da80725fbe3cef33fc103717b4fc1',
};

const once = (s, re, to) => {
	const n = (s.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')) || []).length;
	assert.equal(n, 1, `한 번만 있어야 함: ${re}`);
	return s.replace(re, to);
};
// CONV-02 가 BlogPost 에 넣은 것만 되돌린다
function revertBlog(s) {
	s = once(s, /import \{ OFF_ALT_TITLE, STICKY_LABEL, stickyTrust \} from '\.\.\/lib\/blog-conv\.mjs';\n/, '');
	s = once(s, /\toffAlts\?: [^\n]*CONV-02[^\n]*\n/, '');
	s = once(s, /relatedCards = \[\], offAlts = \[\], offRescue/, 'relatedCards = [], offRescue');
	s = once(s, /\/\/ 12\/28 CONV-02\(TASK-062 트랙 B[\s\S]*?\nconst stickyLine = [^\n]*\n/, '');
	// ① 대안 카드 블록
	s = once(s, /\t*\{offAlts\.length > 0 && \([\s\S]*?\n\t*\)\}\n/, '');
	// ② 가격 줄 + 버튼 class
	s = once(s, /\t*\{affiliateUrl && !soldOut && !offRescue && productPrice \? <p class="r1-pd-price">[^\n]*<\/p> : null\}\n/, '');
	s = once(s, /class=\{offRescue \? "r1-btn r1-btn-light r1-btn-sm" : "r1-btn r1-btn-primary r1-btn-buy"\}/, 'class="r1-btn r1-btn-light r1-btn-sm"');
	// ③ 고정 바
	s = once(s, /(\t*)\{offRescue\n\t*\? (<span class="buy-sticky-price">[^\n]*?<\/span>)\n\t*: <span class="buy-sticky-price">[^\n]*<\/span>\}\n/, '$1$2\n');
	s = once(s, /: STICKY_LABEL\}<\/a>/, ': buyLabel}</a>');
	return s;
}
function revertTable(s) {
	s = once(s, /import \{ OFF_PRODUCTS \} from '\.\.\/lib\/off-products';\nimport \{ isDbOff \} from '\.\.\/lib\/off-rescue\.mjs';\n\/\/ 12\/28 CONV-02 ④[^\n]*\n/, '');
	s = once(s, /\{r\.buyHref \? \(isDbOff\(r\.pid, OFF_PRODUCTS\) \? <small style="color:rgb\(var\(--gray\)\)">판매 종료<\/small> : (<a class="alt-buy"[^\n]*?>가격 보기<\/a>)\) : null\}/, '{r.buyHref ? $1 : null}');
	return s;
}
function revertCompare(s) {
	s = once(s, /\tpid\?: string;[^\n]*CONV-02 ④[^\n]*\n/, '');
	s = once(s, /id: p\.id, pid: pidOf\(p\), /, 'id: p.id, ');
	return s;
}
function revertPage(s) {
	s = once(s, /import \{ getPosts, CURRENT_SUB \} from/, 'import { getPosts } from');
	s = once(s, /import \{ hubForPost, subPath \} from/, 'import { hubForPost } from');
	s = once(s, /import \{ offRescue, isDbOff \} from '\.\.\/\.\.\/lib\/off-rescue\.mjs';\nimport \{ offAltCards \} from '\.\.\/\.\.\/lib\/blog-conv\.mjs';\n/, "import { offRescue } from '../../lib/off-rescue.mjs';\n");
	s = once(s, /\/\/ 12\/28 CONV-02 ①[\s\S]*?sub: CURRENT_SUB\?\.slug \?\? null \}\);\n/, '');
	s = once(s, / offAlts=\{offAlts\}/, '');
	return s;
}

test('되돌림 검사: CONV-02 가 넣은 부분만 되돌리면 4개 파일이 직전 main 과 같다(head·JSON-LD·관련 글·비교표 위치 불변)', () => {
	assert.equal(sha(revertBlog(BLOG)), BASE.blogFile, 'BlogPost.astro');
	assert.equal(sha(revertTable(TABLE)), BASE.tableFile, 'CompareTable.astro');
	assert.equal(sha(revertPage(PAGE)), BASE.pageFile, '[...slug].astro');
	assert.equal(sha(revertCompare(COMPARE)), BASE.compareTs, 'compare.ts');
});

test('head 0바이트: 컴파일 오류 0, 컴파일된 head·스타일 범위·CSS 가 직전 main 과 같다', async () => {
	const body = BLOG.slice(BLOG.indexOf('</head>'));
	assert.ok(!body.includes('CONV-02'), '템플릿 안 CONV-02 주석 없음(HTML 공백 그대로)');
	const rb = await transform(BLOG, { filename: 'BlogPost.astro' });
	assert.deepEqual(rb.diagnostics.filter((d) => d.severity === 1), []);
	const c = rb.code, k = c.indexOf('<html');
	assert.equal(sha(c.slice(c.indexOf('<head>', k), c.indexOf('</head>', k) + 7)), BASE.blogHeadCompiled);
	assert.equal(rb.scope, BASE.blogScope);
	assert.equal(sha(rb.css.join('')), BASE.blogCss);
	const rt = await transform(TABLE, { filename: 'CompareTable.astro' });
	assert.deepEqual(rt.diagnostics.filter((d) => d.severity === 1), []);
	assert.equal(rt.scope, BASE.tableScope);
	assert.equal(sha(rt.css.join('')), BASE.tableCss);
	const rp = await transform(PAGE, { filename: '[...slug].astro' });
	assert.deepEqual(rp.diagnostics.filter((d) => d.severity === 1), []);
	assert.equal(rp.css.length, 0);
	// 새로 만든 이름은 head 에서 쓰지 않는다
	const head = BLOG.slice(BLOG.indexOf('<html lang="ko">'), BLOG.indexOf('</head>'));
	for (const n of ['offAlts', 'stickyLine', 'STICKY_LABEL', 'OFF_ALT_TITLE', 'stickyTrust']) assert.ok(!head.includes(n), n);
});

test('① 대안 카드: 판매 종료 글만, 판매 중·같은 2단계 분류, 리뷰 많은 순 3개, digital 끔', () => {
	const card = (h) => ({ href: `/blog/${h}/`, name: h, score: 80, price: 10000 });
	const pool = [
		{ card: card('a'), on: true, same: true, reviews: 10 },
		{ card: card('b'), on: false, same: true, reviews: 9999 }, // 판매 종료
		{ card: card('c'), on: true, same: false, reviews: 9999 }, // 다른 2단계 분류
		{ card: card('d'), on: true, same: true, reviews: 500 },
		{ card: card('e'), on: true, same: true, reviews: 10 },
	];
	assert.deepEqual(offAltCards(pool, { off: true, sub: null }).map((c) => c.name), ['d', 'a', 'e']); // 같은 수면 원래 순서
	assert.deepEqual(offAltCards(pool, { off: false, sub: null }), []);
	assert.deepEqual(offAltCards(pool, { off: true, sub: 'digital' }), []);
	for (const sub of ['food', 'style', 'family', 'life']) assert.equal(offAltCards(pool, { off: true, sub }).length, 3, sub);
	assert.equal(offAltCards([...pool, { card: card('f'), on: true, same: true, reviews: 1 }], { off: true }).length, OFF_ALT_MAX);
	assert.deepEqual(offAltCards([], { off: true }), []);
	assert.equal(OFF_ALT_TITLE, '지금 바로 구매 가능한 동급 인기 대안');
	// 후보는 관련 글 앞 5개 = 옆 "다른 후기 제품 리뷰" 카드 그대로(card: relatedCards[i]) — 새 링크 없음
	assert.match(PAGE, /const offAlts = offAltCards\(relatedPosts\.slice\(0, 5\)\.map\(\(p, i\) => \(\{\n\tcard: relatedCards\[i\],/);
	assert.match(PAGE, /on: !!factsOf\(p\.data\.productId\) && !isDbOff\(p\.data\.productId, OFF_PRODUCTS\),/); // OPT-33 의 판매 중 판정과 같다
	assert.match(PAGE, /\{ off: !!rescue \|\| \(\(post\.data as any\)\.saleStatus === 'discontinued' && !revived\), sub: CURRENT_SUB\?\.slug \?\? null \}\);/);
	assert.ok(PAGE.indexOf('const relatedCards =') < PAGE.indexOf('const offAlts ='));
	// 화면: 히어로 바로 아래, "사도 되는 이유" 카드 위. 옆 목록과 같은 모양, 카드 링크는 c.href 하나뿐
	const strip = BLOG.match(/\{offAlts\.length > 0 && \([\s\S]*?\n\t*\)\}\n/)[0];
	assert.ok(BLOG.indexOf('</section>', BLOG.indexOf('<section class="r1-kcard r1-pd-hero"')) < BLOG.indexOf(strip), '히어로 아래');
	assert.ok(BLOG.indexOf(strip) < BLOG.indexOf('사도 되는 이유</h2>'), '이유 카드 위');
	assert.match(strip, /<a class="r1-oth" href=\{c\.href\} data-pos="off_alt_card">/);
	assert.equal((strip.match(/href=/g) || []).length, 1);
	assert.match(strip, /loading="lazy" decoding="async"/);
});

test('② "사도 되는 이유": 판매 중이면 큰 구매 버튼 + 가격·할인율, 판매 종료 대체는 예전 작은 버튼, 링크·pos 그대로', () => {
	const card = BLOG.slice(BLOG.indexOf('사도 되는 이유</h2>'), BLOG.indexOf('구매 전 확인하세요'));
	assert.match(card, /\{affiliateUrl && !soldOut && !offRescue && productPrice \? <p class="r1-pd-price"><strong>\{fmtWon\(productPrice\)\}<\/strong>\{facts\?\.orig && <s>\{fmtWon\(facts\.orig\)\}<\/s>\}\{facts\?\.discount && <span class="r1-off">\{facts\.discount\}% 할인<\/span>\}\{priceDateLabel && <small>\{priceDateLabel\} 기준<\/small>\}<\/p> : null\}/);
	assert.ok(card.includes('<a class={offRescue ? "r1-btn r1-btn-light r1-btn-sm" : "r1-btn r1-btn-primary r1-btn-buy"} href={offRescue ? offRescue.href : posHref(buyHref, "reason")} target={offRescue ? undefined : "_blank"} rel={offRescue ? undefined : "nofollow sponsored noopener"} data-pos={offRescue ? "off_reason" : undefined}>{offRescue ? offRescue.label : buyLabel}</a>'));
	// 첫 화면 구매 버튼과 같은 class(첫 화면 버튼은 그대로)
	assert.ok(BLOG.includes('<a class="r1-btn r1-btn-primary r1-btn-buy" id="buy-main"'));
	assert.equal((BLOG.match(/posHref\(buyHref, "/g) || []).length, 5, 'OPT-33: /go/ 구매 버튼 5곳 그대로');
});

test('③ 모바일 고정 바: 판매 중이면 할인율·평점·리뷰 수·기준일, 버튼은 review 고정 바 문구, 판매 종료 대체는 예전 그대로', () => {
	// review 상품 페이지 고정 바(buy('sticky', buyLabel(id, d.discount, true)))의 A안 짧은 문구와 같다
	const render = read('review_site/lib/render.js');
	assert.match(render, /if \(textVariant\(id\) === 'a'\) return short \? '가격 확인하기' :/);
	assert.equal(STICKY_LABEL, '가격 확인하기');
	assert.equal(stickyTrust({ rating: 4.7, reviews: 12431, dateLabel: '12월 28일' }), '★4.7 · 리뷰 1.2만 · 12월 28일 기준');
	assert.equal(stickyTrust({ rating: null, reviews: 523, dateLabel: '12월 28일' }), '리뷰 523 · 12월 28일 기준');
	assert.equal(stickyTrust({ rating: 4.83, reviews: 0, dateLabel: null }), '★4.8');
	assert.equal(stickyTrust({ rating: null, reviews: 0, dateLabel: '12월 28일' }), '12월 28일 기준 · 판매처 가격 우선'); // 신뢰 값이 없으면 예전 문장
	assert.equal(stickyTrust({}), '');
	assert.equal(shortCount(99999), '10만+'); // 수집 상한값은 지어낸 숫자처럼 보이지 않게(review 와 같은 규칙)
	assert.equal(shortCount(9876), '9,876');
	const bar = BLOG.slice(BLOG.indexOf('<div class="buy-sticky" id="buy-sticky">'), BLOG.indexOf('</div>', BLOG.indexOf('<div class="buy-sticky" id="buy-sticky">')));
	assert.ok(bar.includes('? <span class="buy-sticky-price">{productPrice ? fmtWon(productPrice) : (productName || title)}{priceDateLabel && productPrice && <small>{priceDateLabel} 기준 · 판매처 가격 우선</small>}</span>'), '판매 종료 대체: 예전 줄');
	assert.ok(bar.includes("{offRescue ? '판매 종료 · 대안 보기' : STICKY_LABEL}</a>"));
	assert.ok(bar.includes('href={offRescue ? offRescue.href : posHref(buyHref, "sticky")} target={offRescue ? undefined : "_blank"} rel={offRescue ? undefined : "nofollow sponsored noopener"} data-pos={offRescue ? "off_sticky" : undefined}'));
	assert.match(bar, /\{productPrice && facts\?\.discount \? <b [^>]*>\{facts\.discount\}% 할인<\/b> : null\}\{stickyLine && <small style="overflow:hidden;text-overflow:ellipsis">\{stickyLine\}<\/small>\}/);
	// 평점은 소수점 평점만(shownRating), 가격이 없으면 기준일도 없다
	assert.ok(BLOG.includes('const stickyLine = stickyTrust({ rating: shownRating, reviews: shownReviews, dateLabel: productPrice ? priceDateLabel : null });'));
	assert.ok(BLOG.indexOf('const shownRating =') < BLOG.indexOf('const stickyLine ='));
});

test('④ 비교표: DB 판매 종료 행은 /go/ 대신 "판매 종료" 글자, 행·상품명 링크·순서는 그대로', () => {
	assert.ok(TABLE.includes('{r.buyHref ? (isDbOff(r.pid, OFF_PRODUCTS) ? <small style="color:rgb(var(--gray))">판매 종료</small> : <a class="alt-buy" href={posHref(r.buyHref, "table")} target="_blank" rel="nofollow sponsored noopener">가격 보기</a>) : null}'));
	assert.ok(TABLE.includes('<a href={`/blog/${r.id}/`}>{r.name}</a>'), '상품명 링크 그대로');
	assert.ok(COMPARE.includes('id: p.id, pid: pidOf(p), name: shortName(p),'));
	const OFF = new Set(['111']);
	assert.equal(isDbOff('111', OFF), true);
	assert.equal(isDbOff(undefined, OFF), false); // pid 없는 행은 예전처럼 버튼
	// 비교표 위치(INCA-01)는 두 줄 그대로
	assert.ok(BLOG.includes('{comparison && compareTop && <CompareTable comparison={comparison} posHref={posHref} />}'));
	assert.ok(BLOG.includes('{comparison && !compareTop && <CompareTable comparison={comparison} posHref={posHref} />}'));
});

test('표시 규칙: 새 글자에 "최저가"·마감 임박류 문구 없음', () => {
	const conv = read('src/lib/blog-conv.mjs').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
	const blocks = [conv, ...BLOG.split('\n').filter((l) => /offAlts|OFF_ALT_TITLE|stickyLine|STICKY_LABEL|r1-pd-price|% 할인/.test(l) && !/^\s*(\/\/|\{\/\*)/.test(l))];
	for (const b of blocks) assert.ok(!/최저가|마감|임박|품절 ?임박|오늘만|한정|서두르/.test(b), b);
});
