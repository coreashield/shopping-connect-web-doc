// OPT-31 (TASK-048) /travel/ 목록에 여행 비교 가이드(/travel/compare/) 카드 내부 링크. 실행: node --test tests/opt31.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { transform } from '@astrojs/compiler';
import { travelCompareNoindex, TRAVEL_COMPARE_BASE } from '../src/lib/travel-compare.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('OPT-31 /travel/: 비교 가이드 카드가 표 위에, 색인 대상만, /travel/compare/<slug>/ 링크', async () => {
	const s = read('src/pages/travel/index.astro');
	assert.match(s, /getTravelGuides\(\)\)\s*\.filter\(\(g\) => !travelCompareNoindex\(g\.data\.products\)\)/);
	assert.match(s, /href: `\$\{TRAVEL_COMPARE_BASE\}\$\{g\.id\}\/`/);
	assert.ok(s.indexOf('class="tg"') < s.indexOf('<table>'), '카드 섹션이 패키지 표 위');
	assert.match(s, /<img src=\{c\.image\} alt=\{c\.title\} loading="lazy" \/>/);
	const r = await transform(s, { filename: 'index.astro' });
	assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
});

test('OPT-31 1호 글은 카드 대상(판매 중 상품 있음) → /travel/compare/fukuoka-yufuin-beppu-bus-tour/ 링크가 나온다', () => {
	const g = read('src/content/travel-guides/fukuoka-yufuin-beppu-bus-tour.md');
	const products = JSON.parse(g.match(/^products: (.*)$/m)[1]);
	assert.equal(travelCompareNoindex(products), false);
	assert.equal(`${TRAVEL_COMPARE_BASE}fukuoka-yufuin-beppu-bus-tour/`, '/travel/compare/fukuoka-yufuin-beppu-bus-tour/');
	assert.match(g, /^heroImage: "https:\/\/shop-phinf\.pstatic\.net\//m);
});

// 비교 기준은 OPT-31 병합 직전 main(3c859d4b) — origin/main 으로 비교하면 병합 뒤 항상 실패한다(TASK-049 수정)
// TRV-03(12/30)에서 제목·설명·요약을 비교 가이드 중심으로 바꿨다. 이제는 패키지 표(행·칸)와 안내 문구가 그대로인지만 본다
test('OPT-31 기존 목록 보존: 패키지 표와 안내 문구는 OPT-31 이전 main 과 같다', () => {
	const table = (s) => s.replace(/\r/g, '').slice(s.replace(/\r/g, '').indexOf('<table>'), s.replace(/\r/g, '').indexOf('</main>'));
	const before = table(execFileSync('git', ['show', '3c859d4b:src/pages/travel/index.astro'], { encoding: 'utf8' }));
	assert.ok(before.includes('effectiveTripStatus'));
	const now = read('src/pages/travel/index.astro');
	assert.equal(table(now), before);
	assert.match(now, /'@type': 'ItemList',\s*name: tripTitle,\s*itemListElement: trips\.map\(\(t, i\) => \(\{/);   // 표와 같은 상품 목록의 구조화 자료
});
