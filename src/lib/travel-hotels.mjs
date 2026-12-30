// HTL-00 (2026-12-30, TASK-078): 여행 비교 글(/travel/compare/) 아래에 붙이는 도시별 숙소 링크(네이버 여행 커넥트 "호텔 가격비교").
//   자료: src/data/travel-hotel-links.json — 도시·숙소 이름·발급 링크·붙일 글(slugs)만. 평점·요금·사진·예약 표시는 넣지 않는다(통합 이용약관 제8조).
//   링크는 발급받은 naver.me 주소를 그대로 쓴다(/go/ 를 거치지 않고 값도 덧붙이지 않는다). 클릭·예약은 여행 커넥트 화면이 링크별로 센다.
//   끄기: 글 하나는 그 줄의 slugs 에서 빼고, 전부는 자료 파일을 [] 로 둔다. tests/htl00.test.mjs 의 기대값도 같이 고친다.

/** 여행 커넥트 필수 고지. 글자를 바꾸지 않는다 */
export const HOTEL_NOTICE = '이 포스팅은 네이버 여행 커넥트 활동의 일환으로, 예약 발생 시 수수료를 제공받습니다.';
export const HOTEL_BUTTON = '네이버 호텔에서 요금 보기';
export const HOTEL_PRICE_NOTE = '실시간 요금은 네이버 호텔에서 확인';
export const HOTEL_LINK_RE = /^https:\/\/naver\.me\/[A-Za-z0-9]+$/;

/** 이 글에 붙일 숙소(많아야 2곳). 주소가 발급 링크 모양이 아니면 버린다 */
export const hotelsFor = (links, slug) => (links || []).filter((h) => h?.slugs?.includes(slug) && h.name && h.city && HOTEL_LINK_RE.test(h.url || '')).slice(0, 2);

/** 상자 제목: "오사카·교토 숙소 실시간 요금 비교" */
export const hotelTitle = (hotels) => `${[...new Set(hotels.map((h) => h.city))].join('·')} 숙소 실시간 요금 비교`;
