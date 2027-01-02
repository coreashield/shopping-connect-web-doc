// OPT-34 (TASK-058) ① 머리말 판매 종료·DB 판매 중 글 되살림 ② DB 판매 종료 글 본문 구매 링크 구제. 실행: node --test tests/opt34.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { transform } from '@astrojs/compiler';
import { isRevived, rescueBodyHtml } from '../src/lib/sale-state.mjs';
import remarkDiscontinued from '../src/lib/remark-discontinued.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const BASE = 'defa634e0';   // OPT-34 분기 시점 main
const OPT34 = '1dffe7d14';   // OPT-34 병합 커밋(#73)
const OFF = new Set(['111']);

test('OPT-34 되살림: 머리말 discontinued + 사실값 있음 + OFF 아님 일 때만', () => {
	assert.equal(isRevived({ productId: '222', saleStatus: 'discontinued', hasFacts: true, off: OFF }), true);
	assert.equal(isRevived({ productId: '111', saleStatus: 'discontinued', hasFacts: true, off: OFF }), false, 'DB OFF');
	assert.equal(isRevived({ productId: '222', saleStatus: 'discontinued', hasFacts: false, off: OFF }), false, '사실값 없음');
	assert.equal(isRevived({ productId: '222', saleStatus: undefined, hasFacts: true, off: OFF }), false, '원래 판매 중');
});

test('OPT-34 본문 구제: 이 상품 /go/·제휴 주소 링크만 대체, 다른 상품 링크·대체 없음은 그대로', () => {
	const html = '<p>확인: <a href="/go/111?u=https%3A%2F%2Fnaver.me%2Fabc&amp;pos=body" rel="nofollow sponsored noopener" target="_blank">👉 현재 가격 확인하기</a></p>'
		+ '<p><a href="https://naver.me/abc" rel="nofollow sponsored noopener" target="_blank" data-go="/go/111?u=x">상품 자세히 보기</a></p>'
		+ '<p><a href="/go/1112?u=y">다른 상품</a> <a href="/go/999?u=z">비교 상품</a></p>';
	const rescue = { href: '/guide/g1/', label: '이 상품은 판매 종료 · 같은 종류 인기 상품 비교하기' };
	const out = rescueBodyHtml(html, { productId: '111', affiliateUrl: 'https://naver.me/abc', rescue });
	assert.equal((out.match(/data-pos="off_body"/g) || []).length, 2);
	assert.ok(!out.includes('/go/111?') && !out.includes('naver.me/abc"'));
	assert.ok(out.includes('<a href="/go/1112?u=y">다른 상품</a>') && out.includes('<a href="/go/999?u=z">비교 상품</a>'));
	assert.equal(rescueBodyHtml(html, { productId: '111', affiliateUrl: 'https://naver.me/abc', rescue: null }), html);
});

test('OPT-34 remark-discontinued: 되살릴 글은 본문 구매 링크를 지우지 않는다', () => {
	const tree = () => ({ type: 'root', children: [{ type: 'paragraph', children: [{ type: 'link', url: '/go/222?u=x', children: [{ type: 'text', value: '👉 가격' }] }] }] });
	const file = (pid) => ({ path: `misc-${pid}-20261001.md`, data: { astro: { frontmatter: { saleStatus: 'discontinued', productId: pid } } } });
	const plug = remarkDiscontinued({ revivable: new Set(['222']) });
	const t1 = tree(); plug(t1, file('222')); assert.equal(t1.children[0].children[0].type, 'link');
	const t2 = tree(); plug(t2, file('333')); assert.equal(t2.children[0].children[0].type, 'text', '되살림 대상 아니면 예전처럼 제거');
});

test('OPT-34 BlogPost: 화면만 soldOut, head·JSON-LD·메타 설명은 discontinued 그대로, 판매 중 글은 <slot />, 컴파일 오류 0', async () => {
	const at = (rev) => execFileSync('git', ['show', `${rev}:src/layouts/BlogPost.astro`], { encoding: 'utf8' }).split(/\r?\n/);
	const before = at(BASE), now = read('src/layouts/BlogPost.astro').split(/\r?\n/);
	const head = (ls) => ls.slice(ls.findIndex((l) => l.includes('<html')), ls.findIndex((l) => l.includes('<body')));
	assert.deepEqual(head(now), head(before));
	for (const key of ['const discontinued =', 'availability:', 'priceValidUntil()', 'application/ld+json']) {
		assert.deepEqual(now.filter((l) => l.includes(key)), before.filter((l) => l.includes(key)), key);
	}
	// 메타 설명 줄은 1/2 OPT-37 이 고쳤다(판매 종료 글만, tests/opt37.test.mjs) → OPT-34 가 안 바꿨다는 것은 그 병합 커밋으로 본다(opt33 과 같은 방식)
	const meta = (ls) => ls.filter((l) => l.includes('const metaDescription'));
	assert.equal(meta(before).length, 1);
	assert.deepEqual(meta(at(OPT34)), meta(before));
	const body = now.slice(now.findIndex((l) => l.includes('<body')));
	assert.ok(!body.some((l) => /\bdiscontinued\b/.test(l)), '본문 쪽에 discontinued 남지 않음');
	assert.ok(now.includes('const soldOut = discontinued && !revived;'));
	assert.ok(now.some((l) => l.includes('{rescuedBody !== null ? <Fragment set:html={rescuedBody} /> : <slot />}')));
	for (const f of ['src/layouts/BlogPost.astro', 'src/pages/blog/[...slug].astro']) {
		const r = await transform(read(f), { filename: f });
		assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0, f);
	}
});
