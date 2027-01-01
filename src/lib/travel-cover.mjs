// UI-02 (TASK-089, 2027-01-01 대표 승인 · PM 지시) /travel/ 허브 카드의 분위기 커버 고르기.
//   왜: 카드 그림으로 쓰던 heroImage 는 판매처 상품 배너(글자 박힌 PNG·세로 사진)라 카드마다 모양이 달랐다.
//   무엇: 글 슬러그·제목 → 커버 4장 중 하나와 지역 라벨. 순수 함수(의존성·네트워크·파일 읽기 없음).
//   주의: 커버는 AI 로 만든 분위기 그림이고 그 여행지·상품의 실제 사진이 아니다 → 허브 카드에만 쓴다.
//         글 본문·숙소 카드·og:image·JSON-LD image 에는 쓰지 않는다(그쪽은 heroImage 그대로).
//   라벨(QA 1차 재작업, 같은 날): 그림과 따로 정한다. 라벨은 화면에 글자로 나가므로 글에 대해 참인 말만 쓴다.
//         지명이 가리키는 지역('일본'·'동남아'·'홋카이도'·'대마도')과 제목·슬러그에 실제로 있는 낱말('배편'·'스키'·온천)만.
//         '휴양'·'겨울'·'해안'처럼 글이 말하지 않은 분위기 말은 붙이지 않고, 모르는 글은 라벨 없이('') 배지를 숨긴다.
const DIR = '/images/travel-covers/';
export const TRAVEL_COVERS = {
	coastal: `${DIR}coastal-city.webp`,
	winter: `${DIR}winter-ski.webp`,
	seasia: `${DIR}seasia-bay.webp`,
	onsen: `${DIR}japan-onsen.webp`,
};

// 영문 낱말은 앞뒤에 다른 영문자가 붙지 않을 때만 맞춘다('ski' 가 'skincare' 에, 'bali' 가 다른 낱말 안에서 걸리지 않게).
const rx = (en, ko) => new RegExp(`(?<![a-z])(?:${en})(?![a-z])|${ko}`, 'i');
const FERRY = rx('ferry', '배편|여객선|크루즈|페리');
const TSUSHIMA = rx('tsushima', '대마도');
const SKI = rx('ski', '스키');
const HOKKAIDO = rx('sapporo|biei|furano|hokkaido', '삿포로|비에이|후라노|북해도|홋카이도');
// '지산'은 '후지산'에도 들어 있다 → 앞 글자가 '후'면 제외
const RESORT = rx('vivaldi|jisan|gonjiam|high1', '비발디|곤지암|하이원|(?<!후)지산');
const GUAM = rx('guam', '괌');
const SAIPAN = rx('saipan', '사이판');
// 한글 '세부'는 '세부 일정·사항'처럼 흔한 말이라 뒤에 그런 낱말이 오면 지명으로 보지 않는다
const SEASIA = rx('bohol|panglao|kotakinabalu|nhatrang|phuquoc|bali|danang|hoian|cebu|khaolak|phuket', '보홀|팡라오|코타키나발루|나트랑|푸꾸옥|발리|다낭|호이안|세부(?!\\s*(?:일정|사항|정보|내용|항목|조건|안내|코스|비교))|카오락|푸켓');
// '온천'만으로는 일본으로 보내지 않는다(경주·타이베이에도 온천이 있다). 일본 지명이나 '료칸'이 있을 때만.
const JAPAN = rx('fukuoka|yufuin|beppu|tokyo|fuji|hakone|osaka|kyoto|okinawa|jozankei|gero|arashiyama|ryokan', '후쿠오카|유후인|벳부|도쿄|후지|하코네|오사카|교토|오키나와|조잔케이|게로|아라시야마|료칸');
const ONSEN = rx('onsen|ryokan|yufuin|beppu', '온천|료칸|유후인|벳부');

// 그림: 지시서 우선순위 그대로(배편·대마도 → 눈 → 동남아·괌·사이판 → 일본 → 기본).
function coverOf(t) {
	if (FERRY.test(t) || TSUSHIMA.test(t)) return TRAVEL_COVERS.coastal;
	if (SKI.test(t) || HOKKAIDO.test(t) || RESORT.test(t)) return TRAVEL_COVERS.winter;
	if (SEASIA.test(t) || GUAM.test(t) || SAIPAN.test(t)) return TRAVEL_COVERS.seasia;
	if (JAPAN.test(t)) return TRAVEL_COVERS.onsen;
	return TRAVEL_COVERS.coastal;
}
// 라벨: 같은 순서로 보되 참인 말만. 맞는 것이 없으면 ''.
function labelOf(t) {
	if (FERRY.test(t)) return '배편';
	if (TSUSHIMA.test(t)) return '대마도';
	if (SKI.test(t)) return '스키';
	if (HOKKAIDO.test(t)) return '홋카이도';
	if (RESORT.test(t)) return '리조트';
	if (SEASIA.test(t)) return '동남아';
	if (GUAM.test(t)) return '괌';
	if (SAIPAN.test(t)) return '사이판';
	if (JAPAN.test(t)) return ONSEN.test(t) ? '일본·온천' : '일본';
	return '';
}

/** 슬러그와 제목을 함께 보고 커버와 라벨을 고른다. 빈 값·null·모르는 글은 기본 커버에 라벨 없음(''). */
export function pickTravelCover(slug = '', title = '') {
	const text = `${slug ?? ''} ${title ?? ''}`;
	return { src: coverOf(text), regionLabel: labelOf(text) };
}
