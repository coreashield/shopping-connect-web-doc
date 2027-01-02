// CONV-06 (2026-12-28) 비교 가이드 모바일 폭.
//   GuidePost 의 `.guide { max-width: 860px }` 는 빌드에서 범위 속성이 붙어(.guide[data-astro-cid-…], 우선순위 0,2,0)
//   전역 `main { width: 720px; max-width: calc(100% - 2em) }`(0,0,1)의 폰 폭 제한을 덮었다 → 폰에서도 main 이 720px(+패딩 752px):
//   오른쪽이 잘리고 추천 카드가 3열, 하단 구매 바가 첫 화면 밖(qa 실측 360폭 y=1,607px).
//   → `max-width: min(860px, calc(100% - 2em))`. 데스크톱은 그대로(width 720px < 860px), 폰은 화면 폭 - 2em(전역 규칙과 같은 값).
//   min() 을 모르는 옛 브라우저는 이 선언을 버리고 전역 규칙(calc(100% - 2em))을 따르므로 역시 폰 폭에 맞는다.
//   실행: node --test tests/conv06.test.mjs — 정적 검사 + @astrojs/compiler 변환. 빌드·네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { transform } from '@astrojs/compiler';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 12/31 CON-25 가 </head> 뒤에서 바꾼 글자 [지금, 전]: 판매 종료 2곳·평점 안내 1줄. 이것만 되돌려 읽으면 전과 같아야 한다(그래서 아래 고정값은 그대로다). 바뀐 글자는 tests/con25.test.mjs 가 검사.
const CON25 = [["{isTravel ? '판매 종료' : '판매가 끝났거나 제휴에서 빠진 상품'}</span>", '판매 종료</span>'], [/<p>\{isTravel \? '[^']*' : '(평점은 판매처 평점이며, [^']*)'\} 이 사이트는/g, '<p>$1 이 사이트는']];
const read = (p) => CON25.reduce((s, [now, old]) => s.replaceAll(now, old), fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n'));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SRC = read('src/layouts/GuidePost.astro');
const OLD = '.guide { max-width: 860px; margin: 0 auto; }';
const NEW = '.guide { max-width: min(860px, calc(100% - 2em)); margin: 0 auto; }';
// 고정값: CONV-06 직전 main(d1cf90490, CONV-01 병합 뒤)의 GuidePost.astro (CRLF→LF)
const BASE_FILE = 'ab0d26b2831a062e376595a619e6467e639c8f5db41d7e5cd259e702320ecdcb';
// 12/30 CON-15 가 바꾼 조각 [지금, 전]: import 2줄·계산 1줄(설명 1줄)·날짜 문구 네 자리. 이것만 되돌리면 전과 같아야 한다(그래서 위 고정값은 그대로다)
const CON15 = [
	["import { guideTextDate } from '../lib/guide-text-date.mjs';\nimport priceHistory from '../data/price_history.json';\n", ''],
	[/\/\/ CON-15 \(12\/25\)[^\n]*\nconst dated = [^\n]*\n/, ''],
	['{dated ? <p class="price-note">{dated.note}</p> : !hidePrice', '{!hidePrice'],
	["${dated && p.priceChanged ? dated.pick : ''}", ''],
	['${dated ? dated.table : `가격은 ${checkedLabel} 판매처 표시 기준`}(배송비', '가격은 ${checkedLabel} 판매처 표시 기준(배송비'],
	[': dated ? dated.basis : `가격', ': `가격'],
];
const undoCon15 = (src) => CON15.reduce((s, [now, old]) => { assert.equal(s.split(now).length, 2, `CON-15 조각 1번: ${now}`); return s.replace(now, () => old); }, src);

test('되돌림 검사: 바꾼 한 줄만 되돌리면 GuidePost.astro 가 main 과 같다', () => {
	assert.equal(SRC.split(NEW).length - 1, 1, '새 줄 1번');
	assert.ok(!SRC.includes(OLD), '옛 줄 없음');
	assert.equal(sha(undoCon15(SRC).replace(NEW, OLD)), BASE_FILE);
});

test('컴파일: 오류 0, 컴파일된 head·스타일 범위 그대로, CSS 는 .guide 의 max-width 한 곳만 다르다', async () => {
	const a = await transform(SRC.replace(NEW, OLD), { filename: 'GuidePost.astro' });
	const b = await transform(SRC, { filename: 'GuidePost.astro' });
	assert.deepEqual(b.diagnostics.filter((d) => d.severity === 1), []);
	const head = (c) => { const k = c.indexOf('<html'); return c.slice(c.indexOf('<head>', k), c.indexOf('</head>', k) + 7); };
	assert.equal(head(b.code), head(a.code));
	assert.equal(b.scope, a.scope);
	const ca = a.css.join(''), cb = b.css.join('');
	assert.ok(cb.includes('max-width:min(860px,calc(100% - 2em))'));
	assert.equal(cb.replace('max-width:min(860px,calc(100% - 2em))', 'max-width:860px'), ca);
});

test('맞물리는 전역 규칙 그대로: main 은 width 720px · max-width calc(100% - 2em)', () => {
	const g = read('src/styles/global.css');
	assert.match(g, /\nmain \{\n\twidth: 720px;\n\tmax-width: calc\(100% - 2em\);/);
});
