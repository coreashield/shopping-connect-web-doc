// CONV-01 (2026-12-28) 비교 가이드 첫 화면: 추천 카드·비교표 상품 사진, 카드 평점·판매처, 모바일 하단 바 = 판매 중 첫 추천 구매 링크.
//   실행: node --test tests/conv01.test.mjs — 정적 검사 + 순수 함수 + @astrojs/compiler 변환. 빌드·네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { isLogoImage, isProductPhoto } from '../src/lib/snippet.ts';
import { ratingLabel, trustLine, topProduct, shortName, stickyAction, sizedPhoto } from '../src/lib/guide-conv.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SRC = read('src/layouts/GuidePost.astro');
const IMPORTS = "import { isLogoImage, isProductPhoto } from '../lib/snippet';\nimport { trustLine, topProduct, shortName, stickyAction, sizedPhoto } from '../lib/guide-conv.mjs';\n";
const HOTELS = "import TravelHotels from '../components/TravelHotels.astro';\n"; // 12/30 HTL-00: import 한 줄(여행 글에서만 쓰는 숙소 상자). 역시 빼고 비교한다
const BLOCK = /\/\/ ── CONV-01 \(12\/28\)[\s\S]*?\/\/ ── CONV-01 끝\n/;
// 고정값: CONV-01 직전 main(e7d028b1c)의 GuidePost.astro. head 를 일부러 바꾸는 PR 은 이 값을 같이 바꾼다.
//   12/28 CONV-06: <head> 안 <style> 의 .guide max-width 한 줄(모바일 폭) → headSrc·css 갱신. 그 한 줄만 다르다는 것은 tests/conv06.test.mjs 가 검사.
const BASE = {
	//   12/30 CON-15: 머리말 코드에 import 2줄·날짜 계산 → headSrc 만 갱신(컴파일된 head·css 는 그대로). 그 조각만 다르다는 것은 tests/conv06.test.mjs 가 검사.
	headSrc: '05f58c2ffbe63a9c13e09b25f59c2fa3055a83bea1c52e80034cf0f19176ff51', // 파일 처음 ~ </head> (CRLF→LF)
	headCompiled: 'ba75e30c4653acb84563ef24c38bfa58975df4bb9b2c1989697b88dcb0a6e682', // 컴파일된 템플릿의 <head>…</head>
	scope: 'cs26ekm4', // filename 'GuidePost.astro' 로 변환했을 때 스타일 범위
	css: 'f18c8300fe69ef93ca39939b89fbbb9cad643dbe1c50b7a39fe6e024b14a9c4a',
};

test('head 0바이트: import 2줄과 CONV-01 블록을 빼면 파일 처음부터 </head> 까지가 main 과 같다', () => {
	assert.ok(SRC.includes(IMPORTS), 'import 2줄');
	assert.match(SRC, BLOCK, 'CONV-01 블록');
	assert.ok(SRC.includes(HOTELS), 'HTL-00 import');
	const stripped = SRC.replace(IMPORTS, '').replace(HOTELS, '').replace(BLOCK, '');
	assert.equal(sha(stripped.slice(0, stripped.indexOf('</head>') + 7)), BASE.headSrc);
	// 블록에서 새로 만든 이름은 head 에서 쓰지 않는다
	const head = SRC.slice(SRC.indexOf('<!doctype html>'), SRC.indexOf('</head>'));
	for (const k of ['showPhoto', 'topPick', 'trustLine', 'shortName', 'stickyAction', 'sizedPhoto', 'isLogoImage', 'isProductPhoto']) assert.ok(!head.includes(k), k);
});

test('컴파일: 오류 0, 컴파일된 head·스타일 범위·CSS 가 main 과 같다', async () => {
	const r = await transform(SRC, { filename: 'GuidePost.astro' });
	assert.deepEqual(r.diagnostics.filter((d) => d.severity === 1), []);
	const c = r.code; const k = c.indexOf('<html');
	assert.equal(sha(c.slice(c.indexOf('<head>', k), c.indexOf('</head>', k) + 7)), BASE.headCompiled);
	assert.equal(r.scope, BASE.scope);
	assert.equal(sha(r.css.join('')), BASE.css);
});

test('사진: 일반 가이드는 상품 사진 규칙이면서 로고·배너가 아닐 때만(카드·표 두 곳), 여행 사진 태그는 그대로', () => {
	assert.match(SRC, /const showPhoto = \(p: any\) => isProductPhoto\(p\.image\) && !isLogoImage\(p\.image\);/);
	const tags = SRC.match(/\{!isTravel && showPhoto\(p\) && <img [^>]*\/>\}/g) || [];
	assert.equal(tags.length, 2, '카드·표');
	for (const t of tags) {
		assert.match(t, /loading="lazy" decoding="async"/);
		assert.match(t, /onerror="this\.style\.display='none'"/);
	}
	assert.match(tags.find((t) => t.includes('tbl-img')), /width="48" height="48"/);
	// 사진 주소는 보이는 크기의 축소본(QA: 원본 12장 7,522KB → f300_300 196KB). 카드 w640(비율 유지)·표 f300_300 — 화면에서 이미 쓰는 종류
	assert.match(tags.find((t) => t.includes('pick-img')), /src=\{sizedPhoto\(p\.image, 'w640'\)\}/);
	assert.match(tags.find((t) => t.includes('tbl-img')), /src=\{sizedPhoto\(p\.image, 'f300_300'\)\}/);
	const ph = 'https://shop-phinf.pstatic.net/20251113_7/17630143647534sSe3_JPEG/315101016747641_698017434.jpg';
	assert.equal(sizedPhoto(`${ph}?type=o1000`, 'f300_300'), `${ph}?type=f300_300`);
	assert.equal(sizedPhoto(ph, 'w640'), `${ph}?type=w640`);
	assert.equal(sizedPhoto('https://example.com/a_1.jpg', 'w640'), 'https://example.com/a_1.jpg');
	assert.equal(sizedPhoto(undefined, 'w640'), undefined);
	assert.ok(SRC.includes('{isTravel && <img src={p.image} alt={p.name} loading="lazy" class="pick-img" />}'));
	assert.ok(SRC.includes('{isTravel && <img src={p.image} alt="" loading="lazy" width="56" height="44" class="tbl-img" />}'));
	const show = (u) => isProductPhoto(u) && !isLogoImage(u);
	assert.equal(show('https://shop-phinf.pstatic.net/20251113_7/17630143647534sSe3_JPEG/315101016747641_698017434.jpg?type=o1000'), true);
	assert.equal(show('https://shop-phinf.pstatic.net/20250328_1/17431672474919xIlK_PNG/61470554424534671_1489054016.png'), true);
	// isLogoImage 만으로는 못 거르는 실제 사례(% 없는 CP949 "로고", 카카오톡 캡처, 디자인 에셋) — 상품 사진 규칙이 거른다
	for (const u of [
		'https://shop-phinf.pstatic.net/20220131_59/16435554408155Et9S_PNG/BBECB8B2B9E9BCAD_B7CEB0ED_BAEDB7A2.png',
		'https://shop-phinf.pstatic.net/20250424_2/1745480700404aTjIy_PNG/KakaoTalk_20250424_163856758.png',
		'https://shop-phinf.pstatic.net/20230706_216/16886010611066VHE9_PNG/Asset_1_28129.png',
		'https://shop-phinf.pstatic.net/20210101_1/abc_JPEG/%B7%CE%B0%ED.jpg',
		undefined,
	]) assert.equal(show(u), false, String(u));
});

test('실제 가이드: 새 형식 글 상품 중 사진이 붙는 비율, 붙는 사진에 로고 표시 없음', () => {
	const dir = path.join(ROOT, 'src/content/guides');
	let prods = 0; let shown = 0;
	for (const f of fs.readdirSync(dir).filter((x) => /\.mdx?$/.test(x))) {
		const s = fs.readFileSync(path.join(dir, f), 'utf8');
		const fm = s.split(/^---\s*$/m)[1] || '';
		if (!/^verdict:/m.test(fm)) continue;
		const prodsBlock = fm.split(/^products:\s*$/m)[1] || '';
		for (const m of prodsBlock.matchAll(/^\s+image: "?([^"\r\n]+)"?\s*$/gm)) {
			prods++;
			if (isProductPhoto(m[1]) && !isLogoImage(m[1])) { shown++; assert.doesNotMatch(m[1], /logo|banner|B7CEB0ED|%B7%CE%B0%ED/i); }
		}
	}
	assert.ok(prods > 1000, `상품 ${prods}`);
	assert.ok(shown / prods >= 0.8, `사진 ${shown}/${prods}`);
});

test('평점: 소수점 없는 값·없는 값은 숨김, 리뷰 수는 평점과 함께, 판매처는 있을 때만', () => {
	assert.equal(ratingLabel({ rating: 4.6, reviewCount: 10767 }), '평점 4.6 · 리뷰 10,767');
	assert.equal(ratingLabel({ rating: 4.75 }), '평점 4.8');
	assert.equal(ratingLabel({ rating: 4, reviewCount: 3913 }), '');
	assert.equal(ratingLabel({ rating: 5 }), '');
	assert.equal(ratingLabel({ reviewCount: 10 }), '');
	assert.equal(ratingLabel({ rating: 0 }), '');
	assert.equal(trustLine({ rating: 4.6, reviewCount: 10767, store: '씨엘투' }), '평점 4.6 · 리뷰 10,767 · 판매처 씨엘투');
	assert.equal(trustLine({ rating: 4, reviewCount: 3913, store: 'varzar' }), '판매처 varzar');
	assert.equal(trustLine({ rating: 4 }), '');
	assert.match(SRC, /<div class="pick-name">\{p\.name\}<\/div>\n\t*\{trustLine\(p\) && <div class="pick-price">\{trustLine\(p\)\}<\/div>\}/);
	// 표의 평점 칸 규칙도 그대로(같은 기준)
	assert.match(SRC, /p\.rating && !Number\.isInteger\(p\.rating\) \? `\$\{p\.rating\.toFixed\(1\)\}/);
});

test('하단 바: 판매 중 첫 추천 → 표의 첫 판매 중 상품 → 없으면 비교표로, 구매 링크는 pos=sticky', () => {
	assert.ok(SRC.includes('\t\t\t</article>\n\t\t\t{isNew && (topPick'), '템플릿 주석 줄 없음(옛 형식 글 HTML 공백 그대로)');
	const a = { productId: 'a', discontinued: true }; const b = { productId: 'b' }; const c = { productId: 'c' };
	assert.equal(topProduct([{ p: a }, { p: b }], [a, c]), b);
	assert.equal(topProduct([{ p: a }], [a, c]), c);
	assert.equal(topProduct([], [b]), b);
	assert.equal(topProduct([{ p: a }], [a]), null);
	assert.equal(topProduct(), null);
	assert.match(SRC, /const topPick: any = topProduct\(pickRows, tableRows\);/);
	assert.ok(SRC.includes(`? <a class="sticky-cta" href={buyHref(topPick, 'sticky')} rel="nofollow sponsored noopener" target="_blank">`));
	assert.ok(SRC.includes(': <a class="sticky-cta" href="#compare-table">{products.length}종 비교표 보기</a>)}'));
	assert.match(SRC, /const buyHref = \(p: any, pos = 'card'\) => `\/go\/\$\{encodeURIComponent\(p\.productId\)\}\?u=\$\{encodeURIComponent\(p\.affiliateUrl\)\}&pos=\$\{pos\}`;/);
	assert.equal(shortName('[피부전문가용] 코르테 더모 프로텍션 유브이 퍼펙트'), '코르테 더모 프로텍션 유브이 퍼펙트');
	assert.equal(shortName('가'.repeat(30)), `${'가'.repeat(26)}…`);
	assert.equal(shortName('[공식]'), '[공식]');
});

test('여행 가격 숨김 그대로: hidePrice 면 하단 바에 금액 없음, 일반 글은 화면과 같은 금액', () => {
	assert.match(SRC, /const hidePrice = isTravel && !TRAVEL_PRICE_ON;/);
	assert.ok(SRC.includes('{stickyAction(topPick, hidePrice)}'));
	assert.equal(stickyAction({ price: 39900 }, false), '39,900원 · 네이버 가격 보기');
	assert.equal(stickyAction({ price: 39900 }, true), '네이버 가격 보기');
	assert.equal(stickyAction({ price: 0 }, false), '네이버 가격 보기');
	assert.equal(stickyAction({}, false), '네이버 가격 보기');
});

test('가짜 긴급성·최저가 단정 문구 없음, 판매 종료 표시·버튼 모양은 그대로', () => {
	// 주석(설명 문장)은 빼고 화면에 나갈 수 있는 코드 줄만 본다
	const code = (s) => s.split('\n').filter((l) => !/^\s*(\/\/|\/\*\*|\*|\{\/\*)/.test(l));
	const added = [...code(read('src/lib/guide-conv.mjs')), ...code(SRC).filter((l) => /showPhoto|trustLine|topPick|stickyAction|shortName/.test(l))].join('\n');
	for (const w of ['최저가', '마감', '임박', '한정', '오늘만', '서두르', '품절 임박']) assert.ok(!added.includes(w), w);
	assert.equal((SRC.match(/p\.discontinued \? <span class="soldout">판매 종료<\/span>/g) || []).length, 2);
	assert.equal((SRC.match(/<a class="buy" href=\{buyHref\(p, 'pick'\)\}/g) || []).length, 1);
	assert.equal((SRC.match(/<a class="tbuy" href=\{buyHref\(p, 'table'\)\}/g) || []).length, 1);
});
