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
	return stripTable(description);
}
