// CONV-02 상품 글 구매 화면. 실행: node --test tests/conv02.test.mjs
//   12/29 고친 판(#84): food 판매 중 상품 글 반반 — 켠 글만 이유 카드·모바일 하단 바가 바뀐다(판정 1/26).
//   12/29 (가)안(TASK-065, 대표 승인): food 를 뺀 다섯 사이트는 판매 중 상품 글 전부 ②③, 전 사이트 ① 판매 종료 글 대안 카드(digital 뺌)·④ 비교표 "판매 종료".
//   파일 읽기만 한다(DB·네트워크·빌드 없음). BlogPost.astro 의 해당 줄을 그대로 떼어 그리고, 고치기 전 줄(OLD)을 그린 것과 비교한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { transform } from '@astrojs/compiler';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { CONV02_ON, CONV02_REST_ON, CONV02_SITE, CONV02_UNTIL, conv02Arm, conv02Shown, conv02Side, shortCount, stickyTrust, STICKY_LABEL } from '../src/lib/conv02-split.mjs';
import { offAltCards, OFF_ALT_TITLE, OFF_ALT_MAX } from '../src/lib/blog-conv.mjs';
import { isDbOff } from '../src/lib/off-rescue.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BLOG = read('src/layouts/BlogPost.astro'), LINES = BLOG.split('\n');
const line = (part, src = LINES) => { const hit = src.filter((l) => l.includes(part)); assert.equal(hit.length, 1, part); return hit[0]; };
const swap = (s, from, to) => { assert.equal(s.split(from).length, 2, from); return s.replace(from, to); };

// 고치기 전 세 줄(main 93968ca0c). 끈 글은 언제나 이 줄과 같은 HTML 이어야 한다
const OLD = [
	`{affiliateUrl && !soldOut && <a class="r1-btn r1-btn-light r1-btn-sm" href={offRescue ? offRescue.href : posHref(buyHref, "reason")} target={offRescue ? undefined : "_blank"} rel={offRescue ? undefined : "nofollow sponsored noopener"} data-pos={offRescue ? "off_reason" : undefined}>{offRescue ? offRescue.label : buyLabel}</a>}`,
	`<span class="buy-sticky-price">{productPrice ? fmtWon(productPrice) : (productName || title)}{priceDateLabel && productPrice && <small>{priceDateLabel} 기준 · 판매처 가격 우선</small>}</span>`,
	`<a href={offRescue ? offRescue.href : posHref(buyHref, "sticky")} target={offRescue ? undefined : "_blank"} rel={offRescue ? undefined : "nofollow sponsored noopener"} data-pos={offRescue ? "off_sticky" : undefined}>{offRescue ? '판매 종료 · 대안 보기' : buyLabel}</a>`,
];
const NEW = [line('posHref(buyHref, "reason")'), line('<span class="buy-sticky-price">'), line('posHref(buyHref, "sticky")')].map((l) => l.trim());
const buyHrefCode = BLOG.slice(BLOG.indexOf('const buyHref ='), BLOG.indexOf('// 10/5: 버튼 위치 측정'));
const FRONT = [line('const fmtWon ='), buyHrefCode, line('const posHref ='), line('const buyLabel ='), line('const conv02 ='), line('const stickyLine =')].join('\n');

const RULE = read('src/lib/conv02-split.mjs'), dataUrl = (js) => `data:text/javascript,${encodeURIComponent(js)}`;
const compile = async (src) => {
	const { code, diagnostics } = await transform(src, { filename: 'P.astro', compact: true, internalURL: import.meta.resolve('astro/compiler-runtime'), resolvePath: async (s) => s });
	assert.equal(diagnostics.length, 0);
	return code;
};
const page = async (lines, rule = RULE) => {
	const code = await compile(`---\nimport { conv02Shown, STICKY_LABEL, stickyTrust } from 'RULE';\nconst { site, affiliateUrl, productId, pubDate, productPrice, facts, shownRating, shownReviews, priceDateLabel, soldOut, offRescue, productName, title } = Astro.props;\nconst CURRENT_SUB = site ? { slug: site } : null;\n${FRONT}\n---\n<section><ul><li>x</li></ul>\n\t${lines[0]}\n</section>\n{affiliateUrl && !soldOut && (\n\t<div class="buy-sticky">\n\t\t${lines[1]}\n\t\t${lines[2]}\n\t</div>\n)}`);
	const comp = (await import(dataUrl(stripTypeScriptTypes(code).replace("'RULE'", JSON.stringify(dataUrl(rule)))))).default;
	const box = await AstroContainer.create();
	return (props) => box.renderToString(comp, { props });
};
const draw = {
	old: await page(OLD),
	new: await page(NEW),
	off: await page(NEW, swap(RULE, 'export const CONV02_ON = true;', 'export const CONV02_ON = false;')),
	restOff: await page(NEW, swap(RULE, 'export const CONV02_REST_ON = true;', 'export const CONV02_REST_ON = false;')),
	// 사이트·번호와 상관없이 켠 화면(구매 링크에 상품 번호가 들어가 번호가 다른 글끼리는 food 켠 글과 직접 비교할 수 없어서)
	allOn: await page(NEW, swap(RULE, "if (site === CONV02_SITE) return CONV02_ON && conv02Arm({ site, productId, pubDate }) === 'on';\n\treturn CONV02_REST_ON;", 'return true;')),
};
const ON_ID = '807647357156994', OFF_ID = '922336054652480';
const post = { site: 'food', affiliateUrl: 'https://naver.me/abc', productId: ON_ID, pubDate: new Date('2026-07-28'), productPrice: 81900, facts: { discount: 38, orig: 132000 }, shownRating: 4.8, shownReviews: 8888, priceDateLabel: '12월 27일', soldOut: false, offRescue: null, productName: '상품', title: '제목' };
const EXTRAS = [{}, { facts: null, shownRating: null, shownReviews: 0 }, { productPrice: undefined }, { priceDateLabel: null }];
const REST = [null, 'digital', 'style', 'family', 'life'];   // food 를 뺀 다섯 사이트(본사이트 = null)
const hrefs = (h) => h.match(/href="[^"]*"/g);

test('CONV-02 나눔: food·기준 날짜까지·상품 번호 있는 글만, 같은 상품은 같은 쪽', () => {
	assert.deepEqual([CONV02_SITE, CONV02_UNTIL], ['food', '2026-12-28']);
	const arm = (o = {}) => conv02Arm({ site: 'food', productId: ON_ID, pubDate: new Date('2026-07-28'), ...o });
	assert.equal(arm(), 'on');
	assert.equal(arm({ productId: OFF_ID }), 'off');
	assert.equal(arm({ pubDate: new Date('2026-12-28') }), 'on', '기준 날짜 당일은 들어간다');
	assert.equal(arm({ pubDate: new Date('2026-12-29') }), null, '뒤에 나온 글');
	assert.equal(arm({ productId: undefined }), null);
	for (const site of [null, undefined, 'digital', 'style', 'family', 'life']) assert.equal(arm({ site }), null, String(site));
});

test('CONV-02 해시: 값 고정(바뀌면 켠 글·끈 글이 섞인다), 글자·숫자 번호 같은 쪽, 절반 안팎', () => {
	// split_20261229.json 에서 뽑은 번호. 판정이 끝날 때까지 이 결과가 바뀌면 안 된다
	assert.deepEqual(['805688898806561', '1001194433208576', '805474096849167'].map(conv02Side), ['on', 'on', 'on']);
	assert.equal(conv02Side(Number(OFF_ID)), conv02Side(OFF_ID));
	let on = 0; for (let i = 0; i < 10000; i++) if (conv02Side(String(805000000000000 + i * 7919)) === 'on') on++;
	assert.ok(on > 4800 && on < 5200, String(on));
});

test('CONV-02 켜는 범위: food 는 반반의 켠 쪽만, 다섯 사이트는 번호·발행일과 상관없이 전부', () => {
	const at = (o) => conv02Shown({ site: 'food', productId: ON_ID, pubDate: new Date('2026-07-28'), ...o });
	assert.deepEqual([at({}), at({ productId: OFF_ID }), at({ pubDate: new Date('2026-12-29') }), at({ productId: undefined })], [true, false, false, false]);
	for (const site of [...REST, undefined]) for (const productId of [ON_ID, OFF_ID, undefined]) for (const pubDate of [new Date('2026-07-28'), new Date('2026-12-29'), undefined]) {
		assert.equal(conv02Shown({ site, productId, pubDate }), true, JSON.stringify([site, productId, pubDate]));
	}
});

test('CONV-02 끈 글: food 끈 쪽·새 글·번호 없음, 모든 사이트의 판매 종료·구매 링크 없음은 HTML 이 전과 한 글자도 다르지 않다', async () => {
	const rescue = { href: '/guide/g/', label: '이 상품은 판매 종료 · 같은 종류 인기 상품 비교하기', notice: null };
	const food = [{ productId: OFF_ID }, { pubDate: new Date('2026-12-29') }, { productId: undefined }];
	const any = [{ offRescue: rescue }, { soldOut: true }, { affiliateUrl: undefined }];
	const cases = [...food, ...[...REST, 'food'].flatMap((site) => any.map((c) => ({ site, ...c })))];
	for (const c of cases) for (const extra of EXTRAS) {
		const p = { ...post, ...c, ...extra };
		assert.equal(await draw.new(p), await draw.old(p), JSON.stringify([c, extra]));
	}
});

test('CONV-02 (가)안 다섯 사이트: 판매 중 상품 글은 food 켠 글과 같은 화면, CONV02_REST_ON 하나로 예전 화면', async () => {
	assert.equal(await draw.allOn(post), await draw.new(post), 'allOn 은 food 켠 글 화면과 같다');
	for (const site of REST) for (const productId of [ON_ID, OFF_ID, undefined]) for (const pubDate of [new Date('2026-07-28'), new Date('2026-12-29')]) for (const extra of EXTRAS) {
		const p = { ...post, site, productId, pubDate, ...extra };
		const h = await draw.new(p), why = JSON.stringify([site, productId, pubDate, extra]);
		assert.equal(h, await draw.allOn(p), why);
		if (productId === ON_ID) assert.equal(h, await draw.new({ ...p, site: 'food', pubDate: new Date('2026-07-28') }), `같은 번호면 food 켠 글과 한 글자도 같다 ${why}`);
		assert.notEqual(h, await draw.old(p), why);
		assert.equal(await draw.restOff(p), await draw.old(p), why);
		assert.equal(await draw.off(p), h, `food 시험 스위치는 다섯 사이트와 따로 ${why}`);
	}
});

test('CONV-02 스위치: CONV02_ON 은 food 켠 글만, CONV02_REST_ON 은 다섯 사이트만 예전 화면으로', async () => {
	assert.deepEqual([CONV02_ON, CONV02_REST_ON], [true, true]);
	assert.equal(await draw.off(post), await draw.old(post));
	assert.notEqual(await draw.new(post), await draw.old(post));
	assert.equal(await draw.restOff(post), await draw.new(post), 'food 시험은 다섯 사이트 스위치와 따로');
});

test('CONV-02 켠 글: 구매 링크 주소·속성은 그대로, 이유 카드는 가격 줄 + 큰 버튼, 하단 바는 할인율·평점·리뷰·기준일', async () => {
	for (const site of ['food', ...REST]) {
		const p = { ...post, site }, h = await draw.new(p), old = await draw.old(p);
		assert.deepEqual(hrefs(h), hrefs(old), String(site));
		assert.deepEqual(hrefs(h).map((x) => x.match(/pos=(\w+)/)[1]), ['reason', 'sticky'], '클릭 기록의 버튼 위치');
		assert.equal(h.split('target="_blank" rel="nofollow sponsored noopener"').length, 3);
		assert.ok(h.includes('<p class="r1-pd-price"><strong>81,900원</strong><s>132,000원</s><span class="r1-off">38% 할인</span><small>12월 27일 기준</small></p><a class="r1-btn r1-btn-primary r1-btn-buy" href="/go/'));
		assert.ok(h.includes('81,900원<b style="margin-left:.35em;font-size:.78em;color:#f8285a">38% 할인</b><small style="overflow:hidden;text-overflow:ellipsis">★4.8 · 리뷰 8,888 · 12월 27일 기준</small></span>'));
		assert.ok(h.includes(`>${STICKY_LABEL}</a>`));
	}
	// 값이 없으면 그 자리를 비운다(지어내지 않는다)
	const bare = await draw.new({ ...post, facts: null, shownRating: null, shownReviews: 0 });
	assert.ok(!bare.includes('할인') && bare.includes('12월 27일 기준 · 판매처 가격 우선'));
	const noPrice = await draw.new({ ...post, productPrice: undefined });
	assert.ok(!noPrice.includes('r1-pd-price') && !noPrice.includes('% 할인') && noPrice.includes('상품<small'));   // 버튼 문구 "할인 적용가 확인하기"는 원래 있던 것
	for (const x of [await draw.new(post), bare, noPrice]) assert.doesNotMatch(x, /최저가|마감|임박|오늘만|한정|서두르|undefined|NaN|null/);
});

test('CONV-02 하단 바 작은 줄: 평점·리뷰가 없으면 예전 문장, 수집 상한은 10만+, 버튼 문구는 review 고정 바와 같다', () => {
	assert.equal(stickyTrust({ rating: 4.7, reviews: 12431, dateLabel: '12월 28일' }), '★4.7 · 리뷰 1.2만 · 12월 28일 기준');
	assert.equal(stickyTrust({ reviews: 523 }), '리뷰 523');
	assert.equal(stickyTrust({ dateLabel: '12월 28일' }), '12월 28일 기준 · 판매처 가격 우선');
	assert.equal(stickyTrust(), '');
	assert.deepEqual([shortCount(99999), shortCount(9876)], ['10만+', '9,876']);
	// review 상품 페이지 고정 바(buy('sticky', buyLabel(id, d.discount, true)))의 A안 짧은 문구
	assert.match(read('review_site/lib/render.js'), /if \(textVariant\(id\) === 'a'\) return short \? '가격 확인하기' :/);
	assert.equal(STICKY_LABEL, '가격 확인하기');
});

test('CONV-02 BlogPost: 검색용 head 와 고지 줄은 안 건드리고, 켬·끔은 세 줄에서만 쓴다', () => {
	const head = BLOG.slice(BLOG.indexOf('<html'), BLOG.indexOf('<body')), body = BLOG.slice(BLOG.indexOf('<body')).split('\n');
	assert.doesNotMatch(head, /conv02|stickyLine|STICKY_LABEL|offAlts|OFF_ALT/i);
	assert.equal(body.filter((l) => /conv02|stickyLine|STICKY_LABEL/i.test(l)).length, 3);
	assert.ok(BLOG.includes('* 이 글에는 제휴 링크가 포함되어 있으며, 링크를 통해 구매하면 쇼핑로그가 일정액의 수수료를 제공받습니다.'));
	assert.ok(BLOG.includes('이 링크로 구매하면 쇼핑로그가 제휴 수수료를 받습니다.'));
	// 하단 바 높이만큼 바닥 여백(고지·바닥글을 덮지 않게)
	assert.ok(head.includes('body.has-buy-sticky { padding-bottom: calc(4.6rem + env(safe-area-inset-bottom)); }'));
	// 구매 버튼(/go/) 자리 수 그대로(OPT-33)
	assert.equal((BLOG.match(/posHref\(buyHref, "/g) || []).length, 5);
});

test('CONV-02 ① 대안 카드 규칙: 판매 종료 글만, 판매 중·같은 2단계 분류, 리뷰 많은 순 3개, digital 끔', () => {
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
	const PAGE = read('src/pages/blog/[...slug].astro');
	assert.match(PAGE, /const offAlts = offAltCards\(relatedPosts\.slice\(0, 5\)\.map\(\(p, i\) => \(\{\n\tcard: relatedCards\[i\],/);
	assert.match(PAGE, /on: !!factsOf\(p\.data\.productId\) && !isDbOff\(p\.data\.productId, OFF_PRODUCTS\),/); // OPT-33 의 판매 중 판정과 같다
	assert.match(PAGE, /\{ off: !!rescue \|\| \(\(post\.data as any\)\.saleStatus === 'discontinued' && !revived\), sub: CURRENT_SUB\?\.slug \?\? null \}\);/);
	assert.ok(PAGE.indexOf('const relatedCards =') < PAGE.indexOf('const offAlts ='));
	assert.match(PAGE, / offAlts=\{offAlts\} /);
});

test('CONV-02 ① 화면: 히어로 </section> 바로 뒤·이유 카드 위, 대안이 없는 글은 그 자리 HTML 이 전과 한 글자도 다르지 않다', async () => {
	const at = BLOG.indexOf('{offAlts.length > 0 && (');
	const heroEnd = BLOG.lastIndexOf('</section>', at), factsAt = BLOG.indexOf('{facts && (', at);
	assert.equal(heroEnd + '</section>'.length, at, '공백 없이 붙인다');
	assert.ok(BLOG.indexOf('<section class="r1-kcard r1-pd-hero"') < heroEnd && factsAt < BLOG.indexOf('사도 되는 이유</h2>'));
	const region = BLOG.slice(heroEnd, factsAt);
	assert.equal((region.match(/href=/g) || []).length, 1, '카드 링크는 c.href 하나');
	assert.match(region, /<a class="r1-oth" href=\{c\.href\} data-pos="off_alt_card">/);
	assert.match(region, /loading="lazy" decoding="async"/);
	const BEFORE = '</section>\n\t\t\t\t\t';   // main(144d9295d) 의 히어로 끝 ~ 이유 카드 사이
	const mk = async (mid) => {
		const code = await compile(`---\nconst { offAlts } = Astro.props;\nconst OFF_ALT_TITLE = ${JSON.stringify(OFF_ALT_TITLE)};\n${line('const sized =')}\nconst fmtWon = (n: number) => \`\${n.toLocaleString('ko-KR')}원\`;\n---\n<main><section class="r1-kcard r1-pd-hero">히어로${mid}<div class="r1-g2">이유 카드</div></main>`);
		const comp = (await import(dataUrl(stripTypeScriptTypes(code)))).default;
		const box = await AstroContainer.create();
		return (props) => box.renderToString(comp, { props });
	};
	const now = await mk(region), before = await mk(BEFORE);
	assert.equal(await now({ offAlts: [] }), await before({ offAlts: [] }));
	const h = await now({ offAlts: [{ href: '/blog/x/', name: '대안', thumb: 'https://shop-phinf.pstatic.net/a.jpg', score: 81, price: 12900 }, { href: '/blog/y/', name: '대안2', score: null, price: null }] });
	assert.ok(h.includes(`<h2>${OFF_ALT_TITLE}</h2>`) && h.includes('href="/blog/x/" data-pos="off_alt_card"') && h.includes('구매 점수 81점 · 12,900원'), h);
	assert.ok(h.includes('src="https://shop-phinf.pstatic.net/a.jpg?type=f300_300"') && h.includes('<b>대안2</b><small></small>'), h);
	assert.doesNotMatch(h, /\/go\/|undefined|NaN|null/);
});

test('CONV-02 ④ 비교표: DB 판매 종료 행은 /go/ 대신 "판매 종료" 글자, 행·상품명 링크·순서·위치는 그대로', () => {
	const TABLE = read('src/components/CompareTable.astro'), COMPARE = read('src/lib/compare.ts');
	assert.ok(TABLE.includes('{r.buyHref ? (isDbOff(r.pid, OFF_PRODUCTS) ? <small style="color:rgb(var(--gray))">판매 종료</small> : <a class="alt-buy" href={posHref(r.buyHref, "table")} target="_blank" rel="nofollow sponsored noopener">가격 보기</a>) : null}'));
	assert.ok(TABLE.includes('<a href={`/blog/${r.id}/`}>{r.name}</a>'), '상품명 링크 그대로');
	assert.ok(COMPARE.includes('id: p.id, pid: pidOf(p), name: shortName(p),'));
	const OFF = new Set(['111']);
	assert.equal(isDbOff('111', OFF), true);
	assert.equal(isDbOff(undefined, OFF), false); // pid 없는 행은 예전처럼 버튼
	// 비교표 위치(INCA-01)는 두 줄 그대로(#78 OPS-32 가 바꾼 줄 — 이 글 한 줄만 남으면 표 대신 도착 지점). 화면 시험은 tests/ops32.test.mjs 공존 시험
	for (const top of ['compareTop', '!compareTop']) assert.ok(BLOG.includes(`{comparison && ${top} && (comparison.rows.length > 1 ? <CompareTable comparison={comparison} posHref={posHref} /> : <span id="compare-title"></span>)}`), top);
});

test('CONV-02 표시 규칙: 새 글자에 "최저가"·마감 임박류 문구 없음', () => {
	const code = (p) => read(p).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
	const blocks = [code('src/lib/blog-conv.mjs'), code('src/lib/conv02-split.mjs'), ...BLOG.split('\n').filter((l) => /offAlts|OFF_ALT_TITLE|stickyLine|STICKY_LABEL|r1-pd-price|% 할인/.test(l) && !/^\s*(\/\/|\{\/\*)/.test(l))];
	for (const b of blocks) assert.doesNotMatch(b, /최저가|마감|임박|오늘만|한정|서두르/, b.slice(0, 80));
});
