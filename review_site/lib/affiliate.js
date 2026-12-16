// 구매 버튼이 보낼 수 있는 주소: 네이버 제휴링크만. /go/ 함수와 상품 페이지 빌드가 같이 쓴다.
const ALLOWED = [/^naver\.me$/, /^([a-z0-9-]+\.)*naver\.com$/];

export function isNaverLink(link) {
  try {
    const u = new URL(link);
    return /^https?:$/.test(u.protocol) && ALLOWED.some((re) => re.test(u.hostname));
  } catch { return false; }
}
