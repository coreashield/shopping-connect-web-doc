// OPT-36 설명란에 남은 표 기호 제거. 실행: node --test tests/opt36.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transform } from '@astrojs/compiler';
import { descriptionFor, stripTable } from '../src/lib/desc-table.mjs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const S = '카니발 시트 커버는 순정 시트를 오염으로부터 보호하는 차량용 시트 카바다.';
const split = JSON.parse(read('src/data/inc01_compare_top.json'));
const on = { id: 'misc-1-20261201', site: null, split };

test('OPT-36 표 앞까지만 남긴다: 온전한 머리줄·구분선·150자에서 잘린 꼴', () => {
	for (const t of ['| 항목 | 내용 | |---|---| | 제조사 | 문경새재농원 | | 원산지 |', '| 항목 | 내용 | |---', '| 항목 |', '| 항목', '| 항', '|', '| 구분 | 내용 | |---|---| | 중량 | 1.5kg', '| 구분 | 내용 |', '| 항목 | 내용 | |-']) {
		assert.equal(stripTable(`${S} ${t}`), S, t);
	}
	// 본 misc-806202984998747-20261127 의 실제 설명란(12/29 시점)
	const real = '주행 중 시트 사이에 끼는 먼지나 아이들이 흘린 음료 때문에 카니발 실내 관리에 애를 먹는 경우가 많다. 크레이지몬스터 4세대 카니발 KA4 페이스리프트 시트 커버는 차량 내부 순정 시트를 오염으로부터 보호하고 정돈된 인테리어를 유지해 주는 차량용 시트 카바다. | 항';
	assert.equal(stripTable(real), real.slice(0, -4));
});

test('OPT-36 표 바로 앞 소제목은 같이 빼고, 문장은 남긴다', () => {
	for (const h of ['피부 관리에 적합한 핵심 스펙', '다이와 타코이카 X 플러스 1.65m의 주요 사양', '제품 개요', '키친아트 10kg 쌀보관통의 주요 사양은?', '원산지와 구성은 어떠한가?']) {
		assert.equal(stripTable(`${S} ${h} | 항목 | 내용 |`), S, h);
	}
	assert.equal(stripTable(`${S} 이런 고민이 있으신가요? | 항목 |`), `${S} 이런 고민이 있으신가요?`, '사양을 묻지 않는 질문');
	assert.equal(stripTable(`${S} 국내에서 만든 제품입니다 | 항목 |`), `${S} 국내에서 만든 제품입니다`, '마침표 없는 문장');
	assert.equal(stripTable('제조사 | 모델이 같은 제품이다. | 항목 | 내용'), '제조사 | 모델이 같은 제품이다.', '표가 아닌 "|"');
});

test('OPT-36 표 흔적이 없으면 그대로, 남길 글자가 없으면 원문 그대로', () => {
	for (const d of [S, '흰색 | 검정 두 가지다.', '제품의 주요 사양', '', '| 항목 | 내용 |', undefined]) assert.equal(stripTable(d), d);
});

test('OPT-36 보류: digital·food 전체와 INCA-01 시험군·비교군은 바꾸지 않는다', () => {
	const d = `${S} | 항목 | 내용 |`;
	assert.equal(descriptionFor(d, on), S);
	for (const site of ['style', 'family', 'life']) assert.equal(descriptionFor(d, { ...on, site }), S, site);
	for (const site of ['digital', 'food']) assert.equal(descriptionFor(d, { ...on, site }), d, site);
	for (const id of [...split.test, ...split.control]) assert.equal(descriptionFor(d, { ...on, id }), d, id);
});

test('OPT-36 실제 글 전체: 바뀌는 글은 원문의 앞부분이고 표 기호가 없다', () => {
	const dir = new URL('../src/content/blog/', import.meta.url);
	for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
		const m = fs.readFileSync(new URL(f, dir), 'utf8').match(/^description: (".*")\r?$/m);
		if (!m) continue;
		const d = JSON.parse(m[1]), out = stripTable(d);
		if (out === d) continue;
		assert.ok(d.startsWith(out) && !out.includes('|') && out.length >= 40, `${f}: ${out}`);
	}
});

test('OPT-36 글 화면: 정리한 설명란이 머리말 값보다 뒤에 와서 이긴다, 컴파일 오류 0', async () => {
	const f = 'src/pages/blog/[...slug].astro';
	assert.match(read(f), /<BlogPost \{\.\.\.post\.data\} description=\{description\} /);
	// site 에 null 을 넘기면 digital·food 보류가 풀린다
	assert.match(read(f), /descriptionFor\(post\.data\.description, \{ id: post\.id, site: CURRENT_SUB\?\.slug \?\? null, split: inc01Split \}\)/);
	const r = await transform(read(f), { filename: f });
	assert.equal(r.diagnostics.filter((d) => d.severity === 1).length, 0);
	assert.ok(/\.\.\.\(post\.data\),\s*"description":\s*\(description\)/.test(r.code), '컴파일 결과에서도 머리말 값 뒤에 온다');
});
