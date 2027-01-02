// OPT-39 ② 끝이 깨진 설명란 정리. 실행: node --test tests/opt39.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { descriptionFor, stripTable, trimCutTail } from '../src/lib/desc-table.mjs';

const split = JSON.parse(fs.readFileSync(new URL('../src/data/inc01_compare_top.json', import.meta.url), 'utf8'));
// 본 misc-805488694636933-20270101 의 실제 문장(1/2)
const S = '오후만 되면 발바닥이 뻐근하고 슬리퍼를 벗어 던지고 싶은 사람이 많다. 밸롭 칼로링 지압슬리퍼는 발 아치 부분을 받치는 사무실·실내용 건강슬리퍼라서, 책상 앞에서도 걸어 다닐 때도 평범한 실내화 대신 신을 수 있다.';
const CUT = /\[\/?(?:HL?)?$|[.!?] (?:- )?이런(?: 경(?:우(?:에(?: 맞다?)?)?)?)?$/;
const plain = (d) => d.replace(/\[\/?HL\]/g, '').replace(/\s+/g, ' ').trim();   // BlogPost 가 화면에 내보내는 꼴

test('OPT-39 잘린 강조 표시: 마지막 온전한 문장까지만', () => {
	for (const t of ['[', '[/', '[H', '[/H', '[HL', '[/HL']) for (const c of ['판매 페이지 기준 평점은 ', '평점 4.9점', '무게는 1.2kg이고, 판매 페이지 기준 평점은 4.8점']) assert.equal(trimCutTail(`${S} ${c}${t}`), S, c + t);
	assert.equal(trimCutTail(`${S} 평점은 [HL]4.9점[/HL]이고 무게는 [HL]1.2kg[/H`), S, '앞의 온전한 표시는 지우고 본다');
});

test('OPT-39 딸려 온 소제목 "이런 경우에 맞다": 어디서 잘렸든 뺀다', () => {
	for (const t of ['이런', '이런 경', '이런 경우', '이런 경우에', '이런 경우에 맞', '이런 경우에 맞다', '- 이런 경우']) assert.equal(trimCutTail(`${S} ${t}`), S, t);
});

test('OPT-39 남는 문장이 짧으면 상품 문장을 살려 "이다"로 맺는다', () => {
	const a = '세탁기 상판에 물방울이 튀고 먼지가 쌓이는데, 맞는 덮개를 찾기가 번거로웠던 사람이 많다. 꼬꼬미 방수 커버는 65x65 규격으로 나온 다용도 덮개';
	assert.equal(trimCutTail(`${a}이고, 판매 페이지 평점은 4.9점[`), `${a}이다.`);
	assert.equal(trimCutTail(`${a}이며, 판매 페이지 기준 평점은 [HL`), `${a}이다.`);
	assert.equal(trimCutTail(`${a}로, 판매 페이지 기준 평점은 4.9점[/H`), `${a}다.`, '받침 없음');
	assert.equal(trimCutTail('겨울이면 차를 마시는 시간이 길어진다. 협탁은 좌식 로우테이블로, 판매 페이지 기준 평점 4.8점[/H'), '겨울이면 차를 마시는 시간이 길어진다. 협탁은 좌식 로우테이블이다.', '받침 있음');
});

test('OPT-39 짧은 글도 온전한 문장은 지우지 않고, "…하므로"는 맺지 않는다', () => {
	const a = '물이 튀는 집이 많다. 꼬꼬미 커버는 방수 덮개이고, 판매 페이지 평점은 4.9점이다.';
	assert.equal(trimCutTail(`${a} 이런 경우에`), a);
	assert.equal(trimCutTail(`${a} 무게는 [H`), a);
	assert.equal(trimCutTail('물이 튀는 집이 많다. 이 커버는 물을 막아야 하므로, 판매 페이지 평점은 [H'), '물이 튀는 집이 많다.');
});

test('OPT-39 나머지는 글자 하나 바꾸지 않는다', () => {
	for (const d of [S, `${S} 판매 페이지 기준 평점은 4`, `${S} 평점은 [HL]4.9점[/HL]이다.`, `${S} 핵심 사양은 무엇인가? 용량 105ml, 향 블`, `${S} [3+1`, '[2+2] 구성의 밀키트다.', '캠핑 준비자에게 추천', `${S} 이런 상황에서 쓴다.`, '', undefined]) assert.equal(trimCutTail(d), d);
});

test('OPT-39 보류: digital·food 전체와 INCA-01 글은 그대로, 나머지 네 사이트는 정리', () => {
	const d = `${S} 이런 경우에`, on = { id: 'misc-1-20261201', site: null, split };
	for (const site of [null, 'style', 'family', 'life']) assert.equal(descriptionFor(d, { ...on, site }), S, String(site));
	for (const site of ['digital', 'food']) assert.equal(descriptionFor(d, { ...on, site }), d, site);
	for (const id of [...split.test, ...split.control]) assert.equal(descriptionFor(d, { ...on, id }), d, id);
});

test('OPT-39 실제 글 전체: 바뀐 글은 온전한 문장으로 끝나고, 안 바뀐 글에는 이 모양이 없다', () => {
	const dir = new URL('../src/content/blog/', import.meta.url);
	let seen = 0;
	for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
		const m = fs.readFileSync(new URL(f, dir), 'utf8').match(/^description: (".*")\r?$/m);
		if (!m) continue;
		seen++;
		const d = stripTable(JSON.parse(m[1])), out = trimCutTail(d);
		if (out === d) assert.ok(!CUT.test(plain(d)), `${f}: ${d}`);
		else assert.ok(/[.!?]$/.test(out) && !CUT.test(out) && out.length >= 40, `${f}: ${out}`);
	}
	assert.ok(seen > 0, '읽은 글이 없다');
});
