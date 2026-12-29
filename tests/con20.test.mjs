// CON-20 (2026-12-29) 비교 가이드 추천이 다른 상품에 연결된 84개 정정. 실행: node --test tests/con20.test.mjs — 빌드·네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { slug as toSlug } from 'github-slugger';
import { CON20_ON, fixGuidePicks } from '../src/lib/guide-picks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const RAW = read('src/data/guide_picks_fix.json');
const FIXES = JSON.parse(RAW);

const products = ['11', '22', '33', '44'].map((productId) => ({ productId, name: `상품 ${productId}` }));
const picks = () => [{ productId: '11', label: '가', reason: '1번 이유' }, { productId: '22', label: '나', reason: '2번 이유' }, { productId: '33', label: '다', reason: '3번 이유' }];
const fix = (o = {}) => [{ slug: 's', n: 2, from: '22', to: '44', ...o }];

test('정상: 그 순번의 상품 번호만 바뀌고 이름표·이유·다른 추천·원본은 그대로', () => {
	const src = picks(), out = fixGuidePicks('s', src, products, fix());
	assert.deepEqual(out, [picks()[0], { productId: '44', label: '나', reason: '2번 이유' }, picks()[2]]);
	assert.deepEqual(src, picks());
});

test('한 글에 두 건: 둘 다 바뀌고, 맞바꾸는 경우도 한 번에 처리한다', () => {
	const two = [...fix({ n: 1, from: '11', to: '22' }), ...fix({ n: 2, from: '22', to: '11' })];
	assert.deepEqual(fixGuidePicks('s', picks(), products, two).map((k) => k.productId), ['22', '11', '33']);
});

test('안전: 하나라도 어긋나면 받은 배열을 그대로 돌려준다', () => {
	const src = picks();
	const same = (msg, slug, prods, list, on) => assert.equal(fixGuidePicks(slug, src, prods, list, on), src, msg);
	same('지금 연결된 상품이 목록과 다름', 's', products, fix({ from: '99' }));
	same('같은 상품이 다른 순번에 있음', 's', products, fix({ n: 1 }));
	same('맞는 상품이 비교 상품에 없음', 's', products, fix({ to: '99' }));
	same('다른 글', 'other', products, fix());
	same('없는 순번', 's', products, fix({ n: 4 }));
	same('목록이 빔', 's', products, []);
	same('비교 상품이 없음', 's', undefined, fix());
	same('스위치 끔', 's', products, fix(), false);
	assert.equal(fixGuidePicks('s', undefined, products, fix()), undefined);
	assert.deepEqual(fixGuidePicks('s', [], products, fix()), []);
	assert.equal(CON20_ON, true);
});

test('목록: 84건·67편, 한 줄 1건, 같은 자리 두 번 없음, 번호는 숫자만', () => {
	assert.equal(FIXES.length, 84);
	assert.equal(new Set(FIXES.map((f) => f.slug)).size, 67);
	assert.equal(RAW.trim().split('\n').length, FIXES.length + 2);
	assert.equal(new Set(FIXES.map((f) => `${f.slug}#${f.n}`)).size, FIXES.length);
	for (const f of FIXES) {
		assert.deepEqual(Object.keys(f), ['slug', 'n', 'from', 'to']);
		assert.ok([1, 2, 3].includes(f.n) && /^\d+$/.test(f.from) && /^\d+$/.test(f.to) && f.from !== f.to, JSON.stringify(f));
	}
});

test('실제 글: 84건 모두 지금 글에 맞물리고, 목록에 없는 글은 하나도 바뀌지 않는다', () => {
	const seen = new Set(), stale = [];
	let changed = 0;
	for (const f of fs.readdirSync(path.join(ROOT, 'src/content/guides')).filter((x) => /\.mdx?$/.test(x))) {
		const slug = toSlug(f.replace(/\.mdx?$/, '')), d = parseFrontmatter(read(`src/content/guides/${f}`)).frontmatter;
		const mine = FIXES.filter((x) => x.slug === slug), out = fixGuidePicks(slug, d.picks, d.products, FIXES);
		if (!mine.length) { assert.equal(out, d.picks, slug); continue; }
		seen.add(slug);
		for (const x of mine) if (d.picks?.[x.n - 1]?.productId !== x.from || !d.products.some((p) => p.productId === x.to)) stale.push(`${slug}#${x.n}`);
		const diff = out.filter((k, i) => k.productId !== d.picks[i].productId).length;
		assert.equal(diff, mine.length, slug);
		assert.ok(out.length === d.picks.length && out.length >= 2, `${slug}: 추천 수가 그대로 2~3개`);
		assert.ok(new Set(out.map((k) => k.productId)).size >= new Set(d.picks.map((k) => k.productId)).size, `${slug}: 같은 상품이 겹치는 추천이 늘지 않는다`);
		changed += diff;
	}
	assert.deepEqual(stale, [], '글이 바뀌어 더 맞지 않는 줄 — 목록에서 지울 것');
	assert.deepEqual(FIXES.map((x) => x.slug).filter((s) => !seen.has(s)), [], '글이 없는 줄 — 목록에서 지울 것');
	assert.equal(changed, 84);
});

test('가이드 페이지: 프론트매터를 펼친 뒤에 고친 추천을 넘기고, 컴파일 오류가 없다', async () => {
	const src = read('src/pages/guide/[...slug].astro');
	assert.ok(src.includes('<GuidePost {...guide.data} picks={fixGuidePicks(guide.id, guide.data.picks, guide.data.products, picksFix)} slug={guide.id} '));
	assert.ok(src.includes("import picksFix from '../../data/guide_picks_fix.json';"));
	const r = await transform(src, { filename: '[...slug].astro' });
	assert.deepEqual(r.diagnostics.filter((d) => d.severity === 1), []);
});
