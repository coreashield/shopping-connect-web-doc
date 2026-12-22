// OPT-33 (TASK-057) DB 판매 종료(OFF) 상품 글의 죽은 구매 버튼 → 비교 가이드·판매 중 대안. 실행: node --test tests/opt33.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { transform } from '@astrojs/compiler';
import { offRescue, OFF_GUIDE_LABEL, OFF_ALT_LABEL, OFF_NOTICE } from '../src/lib/off-rescue.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
// OPT-33 병합 커밋과 그 직전 — 지금 파일이 아니라 OPT-33 이 바꾼 것만 본다(뒤 PR 이 레이아웃을 고쳐도 깨지지 않게, TASK-057 OPT-27 리베이스에서 수정)
const OPT33 = 'defa634e0';
const OFF = new Set(['111', '222']);
const guide = { href: '/guide/g1/', query: '설거지통', n: 7 };

test('OPT-33 판매 중(ON) 글·머리말 판매 종료 글은 대체하지 않는다(null)', () => {
	assert.equal(offRescue({ productId: '999', guideLink: guide, off: OFF }), null);
	assert.equal(offRescue({ productId: '111', saleStatus: 'discontinued', guideLink: guide, off: OFF }), null);
	assert.equal(offRescue({ productId: undefined, guideLink: guide, off: OFF }), null);
});

test('OPT-33 OFF 글: 비교 가이드 → 판매 중 관련 글(OFF·사실값 없는 글 건너뜀) → /guide/', () => {
	assert.deepEqual(offRescue({ productId: 111, guideLink: guide, off: OFF }), { href: '/guide/g1/', label: OFF_GUIDE_LABEL, notice: null });
	const alts = [{ href: '/blog/a/', productId: '222', on: true }, { href: '/blog/b/', productId: '333', on: false }, { href: '/blog/c/', productId: '444', on: true }];
	assert.deepEqual(offRescue({ productId: '111', guideLink: null, alts, off: OFF }), { href: '/blog/c/', label: OFF_ALT_LABEL, notice: OFF_NOTICE });
	assert.deepEqual(offRescue({ productId: '111', guideLink: null, alts: alts.slice(0, 2), off: OFF }), { href: '/guide/', label: OFF_ALT_LABEL, notice: OFF_NOTICE });
	assert.equal(OFF_GUIDE_LABEL, '이 상품은 판매 종료 · 같은 종류 인기 상품 비교하기');
});

test('OPT-33 BlogPost: /go/ 구매 버튼 5곳 모두 OFF 면 대체 링크·새 창·제휴 rel 없음, 컴파일 오류 0', async () => {
	const s = read('src/layouts/BlogPost.astro');
	assert.equal((s.match(/posHref\(buyHref, "/g) || []).length, 5);
	for (const pos of ['card', 'reason', 'bottom', 'side', 'sticky']) {
		assert.ok(s.includes(`href={offRescue ? offRescue.href : posHref(buyHref, "${pos}")} target={offRescue ? undefined : "_blank"} rel={offRescue ? undefined : "nofollow sponsored noopener"} data-pos={offRescue ? "off_${pos}" : undefined}`), pos);
	}
	assert.equal((s.match(/target="_blank" rel="nofollow sponsored noopener"/g) || []).length, 0, '구매 버튼 rel 고정값이 남지 않음');
	for (const f of ['src/layouts/BlogPost.astro', 'src/pages/blog/[...slug].astro']) {
		const r = await transform(read(f), { filename: f });
		assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0, f);
	}
});

test('OPT-33 검색 노출 보호: <head>·JSON-LD·메타 설명·비교표 위치·discontinued 판정은 OPT-33 직전과 같다', () => {
	const at = (rev) => execFileSync('git', ['show', `${rev}:src/layouts/BlogPost.astro`], { encoding: 'utf8' }).split(/\r?\n/);
	const before = at(`${OPT33}^`), now = at(OPT33);
	const head = (ls) => ls.slice(ls.findIndex((l) => l.includes('<html')), ls.findIndex((l) => l.includes('<body')));
	assert.deepEqual(head(now), head(before));
	for (const key of ['const discontinued =', 'const productLd', 'const metaDescription', 'availability:', 'application/ld+json', '<CompareTable']) {
		assert.deepEqual(now.filter((l) => l.includes(key)), before.filter((l) => l.includes(key)), key);
	}
	// 바뀐 줄은 버튼·뱃지·판매 상태·안내 문장·props 뿐
	const removed = before.filter((l) => !now.includes(l)).map((l) => l.trim());
	assert.ok(removed.every((l) => /posHref\(buyHref|판매 종료<\/span>|판매 상태|r1-fine|buy-note|^\{buyLabel\}$|relatedCards = \[\], affiliateUrl/.test(l)), removed.join('\n'));
});

test('OPT-33 판매 종료 번호 파일: 문자열 번호 배열, 매일 빌더가 쓰고 일일 배치가 커밋', () => {
	const ids = JSON.parse(read('src/data/off_products.json'));
	assert.ok(Array.isArray(ids) && ids.length > 0 && ids.every((x) => /^\d+$/.test(x)));
	assert.match(read('review_site/scripts/build_product_pages.mjs'), /status=eq\.OFF&product_id=in\./);
	assert.match(read('review_site/scripts/review_site_daily.bat'), /git add src\/data\/off_products\.json/);
});
