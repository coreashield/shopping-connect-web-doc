// CONV-08 상품 글 화면 다이어트(style·family·life). 실행: node --test tests/conv08.test.mjs
//   파일 읽기만 한다(DB·네트워크·빌드 없음). 6개 사이트 전 글 전후 비교는 claudedocs/company/tasks/CONV-08/verify.md 에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from '@astrojs/compiler';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { stripTypeScriptTypes } from 'node:module';
import { UX_DIET_ON, UX_DIET_SITES, uxDiet, sectionPreviews } from '../src/lib/ux-diet.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BLOG = read('src/layouts/BlogPost.astro'), LINES = BLOG.split('\n'), SLUG = read('src/pages/blog/[...slug].astro');
const line = (part) => { const hit = LINES.filter((l) => l.includes(part)); assert.equal(hit.length, 1, part); return hit[0].trim(); };
const count = (s, part) => s.split(part).length - 1;
const plain = (md) => md.replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim();

/** 짧은 .astro 조각을 그려 HTML 을 돌려준다 */
const draw = async (src, props) => {
	const { code, diagnostics } = await transform(src, { filename: 'P.astro', compact: true, internalURL: import.meta.resolve('astro/compiler-runtime'), resolvePath: async (s) => s });
	assert.equal(diagnostics.length, 0);
	const { default: comp } = await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(code))}`);
	return (await AstroContainer.create()).renderToString(comp, { props });
};

test('style·family·life 만 켜지고, 스위치를 끄면 모두 꺼진다', () => {
	assert.deepEqual([...UX_DIET_SITES].sort(), ['family', 'life', 'style']);
	assert.equal(UX_DIET_ON, true);
	for (const s of ['style', 'family', 'life']) { assert.equal(uxDiet(s), true, s); assert.equal(uxDiet(s, false), false, s); }
	for (const s of ['digital', 'food', '', null, undefined]) assert.equal(uxDiet(s), false, String(s));
	assert.match(line('const diet ='), /^const diet = isProduct && uxDiet\(CURRENT_SUB\?\.slug\);$/);
});

const BODY = '첫 문단\n\n## 규격은?\n\n규격 글\n\n## **편도 한 방향**, 왕복은?\n\n방향 글\n\n### 자주 묻는 질문\n\nQ1. 세탁은?\n\nA1. 손으로 빤다.\n\n## 마무리\n\n마무리 글\n';
const H2S = [['규격은?', 'a'], ['편도 한 방향, 왕복은?', 'b'], ['자주 묻는 질문', 'c'], ['마무리', 'd']].map(([text, slug]) => ({ text, slug }));

test('소제목 미리보기가 자기 소제목의 글을 보여 준다(FAQ 뒤로 한 칸씩 밀리지 않는다)', () => {
	const want = [['a', '규격 글'], ['b', '방향 글'], ['c', '세탁은? 손으로 빤다.'], ['d', '마무리 글']];
	for (const body of [BODY, BODY.replace(/\n/g, '\r\n')]) assert.deepEqual(sectionPreviews(body, H2S, plain).map((x) => [x.slug, x.preview]), want);
	// 고치기 전 방식(순서로 맞추기)은 FAQ 부터 틀린다 — 이 시험이 그 고장을 잡는다는 확인
	const old = BODY.split(/\n(?=## )/).slice(1).map((x) => plain(x.split('\n').slice(1).join('\n')));
	assert.equal(old[2], '마무리 글');
	assert.equal(old[3], undefined);
});

test('짝이 없는 소제목은 남의 글 대신 빈칸, 질문 번호는 FAQ 에서만 뗀다, 같은 제목이 두 번이면 차례대로', () => {
	assert.deepEqual(sectionPreviews(BODY, [{ text: '없는 제목', slug: 'x' }, ...H2S.slice(3)], plain).map((x) => x.preview), ['', '마무리 글']);
	assert.equal(sectionPreviews('## 규격\n\nA4. 크기다', [{ text: '규격', slug: 'a' }], plain)[0].preview, 'A4. 크기다');
	assert.deepEqual(sectionPreviews('## 색\n\n하나\n\n## 색\n\n둘', [{ text: '색', slug: 'a' }, { text: '색', slug: 'a-1' }], plain).map((x) => x.preview), ['하나', '둘']);
	assert.deepEqual(sectionPreviews(undefined, [], plain), []);
	for (const nl of ['\n', '\r\n']) assert.equal(sectionPreviews(['## 색', '', '![[3종 세트] 세럼 (본품+리필)](https://a.b/c_1.jpg)', '', '네 가지다'].join(nl), [{ text: '색', slug: 'a' }], plain)[0].preview, '네 가지다', '사진 주소가 글자로 보이지 않는다');
	assert.equal(sectionPreviews(`## 긴 글\n\n${'가'.repeat(300)}`, [{ text: '긴 글', slug: 'a' }], plain)[0].preview.length, 140);
});

test('끈 사이트는 예전 미리보기 계산을 그대로 쓰고, #86 이 고치는 줄은 건드리지 않았다', () => {
	assert.match(SLUG, /const sections = uxDiet\(CURRENT_SUB\?\.slug\) \? sectionPreviews\(post\.body, h2s, plain\) : h2s\.map\(/);
	assert.match(SLUG, /facts=\{(?:factsFor\()?factsOf\(pid\)/); // #86 은 이 줄을 factsFor(factsOf(pid), …) 로 감싼다
});

test('할인율이 0 이면 아무것도 찍지 않는다("21,900원0")', async () => {
	const off = [...LINES, ...read('src/components/R1Card.astro').split('\n')].filter((l) => /class="r1-off">/.test(l)).map((l) => l.match(/\{(?:\((?:facts\?|f)\.discount \?\? 0\) > 0|(?:facts\?|f)\.discount) && <span class="r1-off">[^<]*<\/span>\}/)[0]);
	assert.equal(off.length, 3);
	for (const src of off) for (const [discount, want] of [[0, ''], [null, ''], [undefined, ''], [12, '12% 할인']]) {
		const html = await draw(`---\nconst { facts } = Astro.props;\nconst f = facts;\n---\n<p>${src}</p>`, { facts: { discount } });
		assert.equal(html.replace(/<[^>]+>/g, '').trim(), want, `${src} ${discount}`);
	}
	const make = read('review_site/scripts/build_product_pages.mjs').match(/const discount = (.+?);/)[1];
	const calc = new Function('price', 'orig', `return ${make}`);
	assert.deepEqual([calc(21900, 21900), calc(21900, 21950), calc(9000, 10000), calc(9000, null)], [null, null, 10, null]);
});

test('옮기는 카드는 넷이고, 본문 끝 구매 버튼 뒤·비교표 앞에 한 번 그린다', () => {
	assert.equal(BLOG.match(/moveDown\((?!\))/g).length, 4);
	for (const s of ['{moveDown(<section class="r1-kcard r1-tint-orange">', '{facts && moveDown(\n\t\t\t\t\t\t<div class="r1-g3">', '{moveDown(<div class="r1-g2">', 'moveDown(<PricePosition ']) assert.equal(count(BLOG, s), 1, s);
	const at = ['id="article"', ': <slot />}', 'id="buy-bottom"', '{below.length > 0 && <div class="r1 r1-below">{below}</div>}', '{comparison && !compareTop &&', '</article>'].map((s) => { assert.equal(count(BLOG, s), 1, s); return BLOG.indexOf(s); });
	assert.deepEqual([...at].sort((a, b) => a - b), at);
});

test('켠 글만 카드가 내려가고 미리보기가 접히며, 끈 글은 제자리에 그대로다', async () => {
	const front = ['const below: any[] = [];', 'const moveDown ='].map(line).join('\n');
	const fold = line('class="r1-more"').match(/\(\(grid: any\) => .+\)\)\($/)[0];
	const src = `---\nconst { diet } = Astro.props;\nconst sections = [1, 2];\n${front}\n---\n<main>{moveDown(<b>카드</b>)}{${fold}<i>목록</i>)}<article>본문{below.length > 0 && <div>{below}</div>}</article></main>`;
	const html = async (diet) => (await draw(src, { diet })).replace(/<!DOCTYPE html>/, '');
	assert.equal(await html(false), '<main><b>카드</b><i>목록</i><article>본문</article></main>');
	assert.equal(await html(true), '<main><details class="r1-more"><summary>이 글에서 다루는 내용 2가지</summary><i>목록</i></details><article>본문<div><b>카드</b></div></article></main>');
});

test('모양 파일은 켠 글에서만 부르고, 모든 규칙이 .r1-diet 아래에 있다', () => {
	assert.equal(count(BLOG, 'r1-diet.css'), 1);
	assert.match(line('r1-diet.css'), /'r1-diet': diet \}\]\}>\{diet && <link rel="stylesheet" href="\/r1-diet\.css\?v=\d+" \/>\}$/);
	assert.match(line('class="r1-tags"'), /^\{!diet && hashtags\.length > 0 && /);
	const css = read('public/r1-diet.css').replace(/\/\*[\s\S]*?\*\//g, '');
	assert.equal(count(css, '@'), 0);
	const selectors = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((m) => m[1].split(',')).map((s) => s.trim());
	assert.ok(selectors.length > 30);
	for (const s of selectors) assert.match(s, /^\.r1-diet /, s);
	for (const s of ['#047a3e', '.r1-disc-line{font-size:14px', '#article .disclosure{display:none}', '#article p > strong{background:none}']) assert.ok(css.includes(s), s);
	assert.equal(count(css, 'min-height:52px'), 2, '구매 버튼과 하단 바 높이');
});
