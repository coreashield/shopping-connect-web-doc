// CON-12 (2026-12-21) style·family·life 가이드 잔문구 화면 정리. 실행: node --test tests/con12.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMarkdownProcessor, markdownConfigDefaults, parseFrontmatter } from '@astrojs/markdown-remark';
import remarkGuideClean from '../src/lib/remark-guide-clean.mjs';
import { GUIDE_CLEAN_SITES, guideCleanOn, guideSiteOf, isWriterMemo, cleanGuideText } from '../src/lib/guide-clean.mjs';

const render = async (md, frontmatter) => {
	const p = await createMarkdownProcessor({ ...markdownConfigDefaults, remarkPlugins: [[remarkGuideClean, { sites: GUIDE_CLEAN_SITES }]] });
	return (await p.render(md, { frontmatter })).code;
};
const fm = (category, pubDate = '2026-11-20') => ({ query: 'q', products: [{ name: '가나 다라 마바' }], category, pubDate });

test('CON-12 정리 대상: 6개 사이트 전부, 사이트 판정 규칙은 그대로', () => {
	assert.deepEqual(GUIDE_CLEAN_SITES, ['main', 'digital', 'food', 'style', 'family', 'life']);
	assert.equal(guideSiteOf('화장품/미용>클렌징', '2026-11-10'), 'style');
	assert.equal(guideSiteOf('출산/육아>수유', '2026-11-10'), 'family');
	assert.equal(guideSiteOf('가구/인테리어>침구', '2026-11-10'), 'life');
	assert.equal(guideSiteOf('가구/인테리어>침구', '2026-10-14'), 'main');   // 묶음 사이트 이전 글은 본체
	assert.equal(guideSiteOf('식품>떡', '2026-10-01'), 'food');
	for (const c of ['화장품/미용>a', '출산/육아>a', '스포츠/레저>a']) assert.equal(guideCleanOn(c, '2026-11-20'), true, c);
});

test('CON-12 isWriterMemo: 문단 첫머리의 "(작성자 메모, 글 외부)"만', () => {
	assert.equal(isWriterMemo('(작성자 메모, 글 외부) 재료 값을 확인해 주세요.'), true);
	assert.equal(isWriterMemo('  (작성자 메모,글 외부) x'), true);
	assert.equal(isWriterMemo('본문에서 (작성자 메모, 글 외부) 를 언급'), false);
	assert.equal(isWriterMemo('내장재 재질(메모리폼, 고탄성 폼 등)'), false);
	assert.equal(isWriterMemo(undefined), false);
});

test('CON-12 렌더: 메모 문단과 바로 앞 구분선만 빠지고 나머지 문단·다른 구분선은 남는다', async () => {
	const md = '첫 문단.\n\n---\n\n둘째 문단.\n\n---\n(작성자 메모, 글 외부) 발행 전에 **재료** 값을 확인해 주세요.\n\n> (작성자 메모, 글 외부) 인용 안 메모\n\n마지막 문단.\n';
	const html = await render(md, fm('화장품/미용>클렌징'));
	assert.ok(!html.includes('작성자 메모'), html);
	assert.ok(!html.includes('발행 전에'), html);
	assert.equal((html.match(/<hr>/g) || []).length, 1, html);
	for (const s of ['첫 문단.', '둘째 문단.', '마지막 문단.']) assert.ok(html.includes(s), s);
});

test('CON-12 렌더: 정리 대상 밖(가이드 아님)은 메모도 그대로', async () => {
	const md = '---\n(작성자 메모, 글 외부) 남는다.\n';
	const html = await render(md, { category: '화장품/미용>a', pubDate: '2026-11-20' });   // query·products 없음 = 상품 글
	assert.ok(html.includes('작성자 메모'));
});

test('CON-12 실제 글: style 여드름클렌징폼 1110 화면에 메모·명시 잔문구 0', async () => {
	const raw = fs.readFileSync(new URL('../src/content/guides/beauty-클렌징-클렌징폼-여드름클렌징폼-20261110.md', import.meta.url), 'utf8');
	const { frontmatter, content } = parseFrontmatter(raw);
	assert.ok(content.includes('(작성자 메모, 글 외부)'), '원본 md 는 그대로');
	const html = await render(content, frontmatter);
	assert.ok(!/작성자 메모|발행 전에 재료|재료 상품 중|\bfeatures\b/.test(html), '화면 잔문구');
	assert.ok(html.includes('오프온 살리실산'), '메모 앞 본문은 남는다');
	assert.ok(!/<hr>\s*$/.test(html.trim()), '글 끝에 빈 구분선이 남지 않는다');
	assert.ok(!/재료 중/.test(cleanGuideText(frontmatter.picks[0].reason, frontmatter.products)), '프론트매터(추천 이유)도 정리');
});
