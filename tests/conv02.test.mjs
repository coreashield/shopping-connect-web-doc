// CONV-02 고친 판 (12/29) food 판매 중 상품 글 반반 — 켠 글만 이유 카드·모바일 하단 바가 바뀐다. 실행: node --test tests/conv02.test.mjs
//   파일 읽기만 한다(DB·네트워크·빌드 없음). BlogPost.astro 의 해당 줄을 그대로 떼어 그리고, 고치기 전 줄(OLD)을 그린 것과 비교한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { transform } from '@astrojs/compiler';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { CONV02_ON, CONV02_SITE, CONV02_UNTIL, conv02Arm, conv02Side, shortCount, stickyTrust, STICKY_LABEL } from '../src/lib/conv02-split.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BLOG = read('src/layouts/BlogPost.astro'), LINES = BLOG.split('\n');
const line = (part, src = LINES) => { const hit = src.filter((l) => l.includes(part)); assert.equal(hit.length, 1, part); return hit[0]; };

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
const page = async (lines, rule = RULE) => {
	const src = `---\nimport { CONV02_ON, conv02Arm, STICKY_LABEL, stickyTrust } from 'RULE';\nconst { site, affiliateUrl, productId, pubDate, productPrice, facts, shownRating, shownReviews, priceDateLabel, soldOut, offRescue, productName, title } = Astro.props;\nconst CURRENT_SUB = site ? { slug: site } : null;\n${FRONT}\n---\n<section><ul><li>x</li></ul>\n\t${lines[0]}\n</section>\n{affiliateUrl && !soldOut && (\n\t<div class="buy-sticky">\n\t\t${lines[1]}\n\t\t${lines[2]}\n\t</div>\n)}`;
	const { code, diagnostics } = await transform(src, { filename: 'P.astro', compact: true, internalURL: import.meta.resolve('astro/compiler-runtime'), resolvePath: async (s) => s });
	assert.equal(diagnostics.length, 0);
	const comp = (await import(dataUrl(stripTypeScriptTypes(code).replace("'RULE'", JSON.stringify(dataUrl(rule)))))).default;
	const box = await AstroContainer.create();
	return (props) => box.renderToString(comp, { props });
};
const draw = { old: await page(OLD), new: await page(NEW), off: await page(NEW, RULE.replace('CONV02_ON = true', 'CONV02_ON = false')) };
const ON_ID = '807647357156994', OFF_ID = '922336054652480';
const post = { site: 'food', affiliateUrl: 'https://naver.me/abc', productId: ON_ID, pubDate: new Date('2026-07-28'), productPrice: 81900, facts: { discount: 38, orig: 132000 }, shownRating: 4.8, shownReviews: 8888, priceDateLabel: '12월 27일', soldOut: false, offRescue: null, productName: '상품', title: '제목' };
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

test('CONV-02 끈 글: 다른 사이트·끈 쪽·새 글·번호 없음·판매 종료는 HTML 이 전과 한 글자도 다르지 않다', async () => {
	const rescue = { href: '/guide/g/', label: '이 상품은 판매 종료 · 같은 종류 인기 상품 비교하기', notice: null };
	const cases = [{ site: null }, { site: 'digital' }, { site: 'life' }, { productId: OFF_ID }, { pubDate: new Date('2026-12-29') }, { productId: undefined }, { offRescue: rescue }, { soldOut: true }, { affiliateUrl: undefined }];
	for (const c of cases) for (const extra of [{}, { facts: null, shownRating: null, shownReviews: 0 }, { productPrice: undefined }, { priceDateLabel: null }]) {
		const p = { ...post, ...c, ...extra };
		assert.equal(await draw.new(p), await draw.old(p), JSON.stringify([c, extra]));
	}
});

test('CONV-02 스위치 CONV02_ON 하나로 켠 글도 전부 예전 화면', async () => {
	assert.equal(CONV02_ON, true);
	assert.equal(await draw.off(post), await draw.old(post));
	assert.notEqual(await draw.new(post), await draw.old(post));
});

test('CONV-02 켠 글: 구매 링크 주소·속성은 그대로, 이유 카드는 가격 줄 + 큰 버튼, 하단 바는 할인율·평점·리뷰·기준일', async () => {
	const h = await draw.new(post), old = await draw.old(post);
	assert.deepEqual(hrefs(h), hrefs(old));
	assert.deepEqual(hrefs(h).map((x) => x.match(/pos=(\w+)/)[1]), ['reason', 'sticky'], '클릭 기록의 버튼 위치');
	assert.equal(h.split('target="_blank" rel="nofollow sponsored noopener"').length, 3);
	assert.ok(h.includes('<p class="r1-pd-price"><strong>81,900원</strong><s>132,000원</s><span class="r1-off">38% 할인</span><small>12월 27일 기준</small></p><a class="r1-btn r1-btn-primary r1-btn-buy" href="/go/'));
	assert.ok(h.includes('81,900원<b style="margin-left:.35em;font-size:.78em;color:#f8285a">38% 할인</b><small style="overflow:hidden;text-overflow:ellipsis">★4.8 · 리뷰 8,888 · 12월 27일 기준</small></span>'));
	assert.ok(h.includes(`>${STICKY_LABEL}</a>`));
	// 값이 없으면 그 자리를 비운다(지어내지 않는다)
	const bare = await draw.new({ ...post, facts: null, shownRating: null, shownReviews: 0 });
	assert.ok(!bare.includes('할인') && bare.includes('12월 27일 기준 · 판매처 가격 우선'));
	const noPrice = await draw.new({ ...post, productPrice: undefined });
	assert.ok(!noPrice.includes('r1-pd-price') && !noPrice.includes('% 할인') && noPrice.includes('상품<small'));   // 버튼 문구 "할인 적용가 확인하기"는 원래 있던 것
	for (const x of [h, bare, noPrice]) assert.doesNotMatch(x, /최저가|마감|임박|오늘만|한정|서두르|undefined|NaN|null/);
});

test('CONV-02 하단 바 작은 줄: 평점·리뷰가 없으면 예전 문장, 수집 상한은 10만+', () => {
	assert.equal(stickyTrust({ rating: 4.7, reviews: 12431, dateLabel: '12월 28일' }), '★4.7 · 리뷰 1.2만 · 12월 28일 기준');
	assert.equal(stickyTrust({ reviews: 523 }), '리뷰 523');
	assert.equal(stickyTrust({ dateLabel: '12월 28일' }), '12월 28일 기준 · 판매처 가격 우선');
	assert.equal(stickyTrust(), '');
	assert.deepEqual([shortCount(99999), shortCount(9876)], ['10만+', '9,876']);
});

test('CONV-02 BlogPost: 검색용 head 와 고지 줄은 안 건드리고, 켬·끔은 세 줄에서만 쓴다', () => {
	const head = BLOG.slice(BLOG.indexOf('<html'), BLOG.indexOf('<body')), body = BLOG.slice(BLOG.indexOf('<body')).split('\n');
	assert.doesNotMatch(head, /conv02|stickyLine|STICKY_LABEL/i);
	assert.equal(body.filter((l) => /conv02|stickyLine|STICKY_LABEL/i.test(l)).length, 3);
	assert.ok(BLOG.includes('* 이 글에는 제휴 링크가 포함되어 있으며, 링크를 통해 구매하면 쇼핑로그가 일정액의 수수료를 제공받습니다.'));
	assert.ok(BLOG.includes('이 링크로 구매하면 쇼핑로그가 제휴 수수료를 받습니다.'));
	// 하단 바 높이만큼 바닥 여백(고지·바닥글을 덮지 않게)
	assert.ok(head.includes('body.has-buy-sticky { padding-bottom: calc(4.6rem + env(safe-area-inset-bottom)); }'));
});
