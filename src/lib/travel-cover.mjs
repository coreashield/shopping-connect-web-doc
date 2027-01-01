// UI-02 (TASK-089, 2027-01-01 대표 승인 · PM 지시) /travel/ 허브 카드의 분위기 커버 고르기.
//   왜: 카드 그림으로 쓰던 heroImage 는 판매처 상품 배너(글자 박힌 PNG·세로 사진)라 카드마다 모양이 달랐다.
//   무엇: 글 슬러그·제목 → 커버 4장 중 하나와 지역 라벨. 순수 함수(의존성·네트워크·파일 읽기 없음).
//   주의: 커버는 AI 로 만든 분위기 그림이고 그 여행지·상품의 실제 사진이 아니다 → 허브 카드에만 쓴다.
//         글 본문·숙소 카드·og:image·JSON-LD image 에는 쓰지 않는다(그쪽은 heroImage 그대로).
const DIR = '/images/travel-covers/';
export const TRAVEL_COVERS = {
	coastal: `${DIR}coastal-city.webp`,
	winter: `${DIR}winter-ski.webp`,
	seasia: `${DIR}seasia-bay.webp`,
	onsen: `${DIR}japan-onsen.webp`,
};

// 영문 낱말은 앞뒤에 다른 영문자가 붙지 않을 때만 맞춘다('ski' 가 'skin' 에, 'bali' 가 'kotakinabalu' 류에 걸리지 않게).
const en = (words) => `(?<![a-z])(?:${words})(?![a-z])`;
// 순서가 곧 우선순위다: 배편 글에 '후쿠오카·오사카'가 있어도 온천이 아니라 해안·배편으로 간다.
const RULES = [
	{ re: new RegExp(`${en('ferry|tsushima')}|배편|대마도|여객선|크루즈`, 'i'), src: TRAVEL_COVERS.coastal, regionLabel: '해안·배편' },
	// '지산'은 '후지산'에도 들어 있다 → 앞 글자가 '후'면 제외(도쿄 후지산 글이 스키 커버로 가던 오탐)
	{ re: new RegExp(`${en('sapporo|biei|furano|hokkaido|ski|vivaldi|jisan|gonjiam|high1')}|스키|삿포로|비에이|후라노|북해도|비발디|곤지암|하이원|(?<!후)지산`, 'i'), src: TRAVEL_COVERS.winter, regionLabel: '겨울·설경' },
	{ re: new RegExp(`${en('bohol|panglao|kotakinabalu|nhatrang|phuquoc|bali|danang|hoian|cebu|guam|saipan|khaolak|phuket')}|보홀|팡라오|코타키나발루|나트랑|푸꾸옥|발리|다낭|호이안|세부|괌|사이판|카오락|푸켓`, 'i'), src: TRAVEL_COVERS.seasia, regionLabel: '동남아·휴양' },
	{ re: new RegExp(`${en('fukuoka|yufuin|beppu|tokyo|fuji|hakone|osaka|kyoto|okinawa|jozankei|gero|arashiyama')}|후쿠오카|유후인|벳부|도쿄|후지|하코네|오사카|교토|오키나와|조잔케이|게로|아라시야마|료칸|온천`, 'i'), src: TRAVEL_COVERS.onsen, regionLabel: '일본·온천' },
];
const FALLBACK = { src: TRAVEL_COVERS.coastal, regionLabel: '해안·도시' };

/** 슬러그와 제목을 함께 보고 커버를 고른다. 빈 값·null·모르는 글은 기본 커버. */
export function pickTravelCover(slug = '', title = '') {
	const text = `${slug ?? ''} ${title ?? ''}`;
	const hit = RULES.find((r) => r.re.test(text));
	return hit ? { src: hit.src, regionLabel: hit.regionLabel } : { ...FALLBACK };
}
