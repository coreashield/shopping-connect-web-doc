// 12/21 OPT-33(TASK-057): DB 판매 종료(status=OFF) 글 상품 번호. 매일 review_site/scripts/build_product_pages.mjs 가 갱신.
import ids from '../data/off_products.json';

export const OFF_PRODUCTS: Set<string> = new Set((ids as string[]).map(String));
