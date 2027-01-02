// 12/29 OPT-36(opt-aeo 제안, PM B 결재 12/29): 상품 글 설명란에 딸려 온 본문 표 기호 빼기(렌더 시점만, md 파일은 그대로).
//   왜: 요약 블록이 없는 글은 발행기가 본문 앞 150자를 그대로 설명란에 넣어 "…판매된다. | 항목 | 내용 | |---|---|"처럼 끝났다.
//     같은 글자가 메타 설명·JSON-LD·첫 화면 소개 문단에 나가고 네이버 검색 결과에도 실렸다(12/24 확인).
//   규칙: 표가 시작된 흔적이 있을 때만 그 앞까지 남기고, 표 바로 앞 소제목("…의 주요 사양")도 뺀다. 글자를 새로 쓰지 않는다.
//   보류: digital 전체(REV-02 판정 1/13 뒤), INCA-01 시험군·비교군 372편(최종 판정 2/8 뒤) — 판정이 끝나면 descriptionFor 의 조건을 한 줄씩 지운다.
//     food 전체(CONV-02 시험이 끝나는 1/27 까지, PM 결정 12/30: 14편 중 13편이 시험 안에 있고 소개 문단이 짧아지면 시험하는 구매 버튼 자리가 움직인다).
//   되돌리기: revert PR(원본 글이 그대로라 다음 배포에 바로 돌아온다).

// 표가 시작된 흔적: "| 항목", 구분선("|---"), 150자에서 잘려 끝에 남은 "|"·"| 항"
const TABLE = /\|\s*(?:항목\s*(?:\||$)|:?-+:?\s*(?:\||$)|항?\s*$)/;
const HEADING_MAX = 45;   // 실제 소제목은 가장 긴 것이 30자 안팎 — 이보다 길면 문장으로 보고 남긴다
const SENTENCE_END = /[.!?](?=\s|$)/g;
const endOfLastSentence = (s) => [...s.matchAll(SENTENCE_END)].reduce((_, m) => m.index + 1, 0);

export function stripTable(description) {
	if (typeof description !== 'string') return description;
	const at = description.search(TABLE);
	if (at < 0) return description;
	// 표 머리줄이 "항목"이 아니어도 통째로 빠지게, 마지막 문장이 끝난 뒤 첫 "|" 에서 자른다
	const from = endOfLastSentence(description.slice(0, at));
	const head = description.slice(0, description.indexOf('|', from)).trim();
	const tail = head.slice(from).trim();
	let kept = tail && tail.length <= HEADING_MAX && !/(?:[다죠까]|(?<!개)요)$/.test(tail) ?head.slice(0, from).trim() : head;
	// 물음표 소제목("주요 사양은?")은 문장처럼 보이므로 사양을 묻는 짧은 것만 뺀다
	if (kept.endsWith('?')) {
		const q = endOfLastSentence(kept.slice(0, -1));
		const last = kept.slice(q).trim();
		if (q > 0 && last.length <= HEADING_MAX && /사양|스펙|제원|구성/.test(last)) kept = kept.slice(0, q).trim();
	}
	return kept || description;
}

/** 이 글에 넘길 설명란. site: 서브 사이트 이름(본사이트는 null), split: src/data/inc01_compare_top.json */
export function descriptionFor(description, { id, site, split }) {
	if (site === 'digital') return description;
	if (site === 'food') return description;
	if (split.test.includes(id) || split.control.includes(id)) return description;
	return trimCutTail(stripTable(description));
}

// 1/2 OPT-39 ②(opt-aeo 제안, PM B 결재 12/31·1/1): 발행기가 본문 앞 150자를 그대로 잘라 끝이 깨진 설명란 정리(렌더 시점만, md 파일은 그대로).
//   ⓐ 강조 표시 [HL] 가운데가 잘린 글("…평점은 [H") ⓑ 첫 소제목 "이런 경우에 맞다"가 딸려 온 글("…이다. 이런 경우에")
//   규칙: 마지막 온전한 문장까지만 남긴다. 그러면 90자가 안 되는 글은 상품을 말하는 하나뿐인 문장이 통째로 사라지므로,
//     끊긴 그 문장을 ", 판매 페이지 … 평점은 [H" 앞에서 끊어 "…이다."로 맺는다(PM 승인 1/2). 문장 중간에서 끊긴 다른 글은 손대지 않는다(PM 결정 1/1).
//   보류(digital·food·INCA-01)는 descriptionFor 의 조건을 그대로 따른다. 되돌리기: revert PR.
const CUT_MARK = /\[\/?(?:HL?)?$/;
const CUT_LIST = /[.!?] (?:- )?이런(?: 경(?:우(?:에(?: 맞다?)?)?)?)?$/;
const KEEP_MIN = 90;
const hasFinal = (ch) => (ch.charCodeAt(0) - 0xac00) % 28 > 0;   // 받침이 있는가

export function trimCutTail(description) {
	if (typeof description !== 'string') return description;
	const s = description.replace(/\[\/?HL\]/g, '').replace(/\s+/g, ' ').trim();
	if (!CUT_MARK.test(s) && !CUT_LIST.test(s)) return description;
	const end = endOfLastSentence(s);
	const kept = s.slice(0, end).trim();
	if (kept.length >= KEEP_MIN) return kept;
	// 끊긴 마지막 문장 안에서만 찾는다(앞의 온전한 문장은 지우지 않는다). "…하므로"는 "하므다"가 되므로 맺지 않는다
	const clause = s.slice(end).match(/^(.+?)(이고|이며|으로|(?<!므)로), 판매 페이지[^,]*$/);
	if (clause) return s.slice(0, end) + clause[1] + (clause[2] !== '로' || hasFinal(clause[1].at(-1)) ? '이다.' : '다.');
	return kept || description;
}
