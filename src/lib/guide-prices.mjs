// 12/18 OPT-23 (TASK-033·034): 비교 가이드 가격·판매 상태를 데이터 파일로 덮어쓴다.
//   왜: 가이드 1,155편은 발행 뒤 가격을 다시 쓰는 도구가 없었다(web_doc_price_sync 는 블로그만).
//       12/18 DB 대조: 가격 다름 463편, DB OFF 상품 노출 380편(529칸). OPT-20 이 상품 글 → 가이드로 보내므로 전환에 직결.
//   방식: md 파일은 그대로 두고 src/data/guide_prices.json({상품번호: {price, status, checkedAt}})을 렌더 때 덮어쓴다.
//       파일이 비었으면 frontmatter 그대로(회귀 0). 생성기: scripts/build_guide_prices.mjs
//   OFF = 브랜드커넥트 진행 종료(제휴 링크 꺼짐) → 구매 버튼 대신 "판매 종료", 추천 카드에서 숨김, 표 맨 아래.
//   BLOCKED = 신고 접수 등으로 발행 금지 → 표시 목록에서 아예 뺀다.
//   끄기: GUIDE_PRICES_ON = false

export const GUIDE_PRICES_ON = true;

const validPrice = (v) => (Number.isSafeInteger(v) && v > 0 ? v : null);
const validDay = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * @param {{products: any[], picks?: any[], priceCheckedAt?: string}} guide frontmatter 일부
 * @param {Record<string, {price?: number, status?: string, checkedAt?: string}> | null | undefined} prices
 * @returns {{products: any[], picks: any[], priceCheckedAt: string|undefined, changed: boolean, nChanged: number, nOff: number, nBlocked: number}}
 *   products: 표시할 상품(BLOCKED 제외, OFF 는 discontinued:true) / picks: 판매 중 상품을 가리키는 추천만
 *   priceCheckedAt: 표시 중 모든 상품이 데이터 파일에 있으면 그중 가장 이른 확인일, 아니면 원래 값
 */
export function applyGuidePrices(guide, prices) {
  const products = guide?.products || [];
  const picks = guide?.picks || [];
  const same = { products, picks, priceCheckedAt: guide?.priceCheckedAt, changed: false, nChanged: 0, nOff: 0, nBlocked: 0 };
  if (!GUIDE_PRICES_ON || !prices || typeof prices !== 'object' || !Object.keys(prices).length) return same;

  let nChanged = 0; let nOff = 0; let nBlocked = 0; let allHave = true; let minDay = null;
  const out = [];
  for (const p of products) {
    const e = prices[String(p.productId)];
    if (!e) { allHave = false; out.push(p); continue; }
    if (e.status === 'BLOCKED') { nBlocked++; continue; }
    const day = validDay(e.checkedAt);
    if (day) minDay = !minDay || day < minDay ? day : minDay; else allHave = false;
    if (e.status === 'OFF') { nOff++; out.push({ ...p, discontinued: true }); continue; }
    const np = validPrice(e.price);
    if (e.status === 'ON' && np && np !== p.price) {
      nChanged++;
      const q = { ...p, price: np, priceChanged: true };
      if (validPrice(p.unitPrice) && validPrice(p.price)) q.unitPrice = Math.round((p.unitPrice * np) / p.price);
      out.push(q);
      continue;
    }
    out.push(p);
  }
  const live = new Set(out.filter((p) => !p.discontinued).map((p) => String(p.productId)));
  return {
    products: out,
    picks: picks.filter((k) => live.has(String(k.productId))),
    priceCheckedAt: allHave && minDay ? minDay : guide?.priceCheckedAt,
    changed: nChanged + nOff + nBlocked > 0,
    nChanged, nOff, nBlocked,
  };
}

/** 비교표 순서: 판매 중 먼저(단가 또는 가격 오름차순), 판매 종료는 맨 아래(같은 기준) */
export function sortTableRows(products, hasUnit) {
  const key = (p) => (hasUnit ? p.unitPrice || Infinity : p.price);
  return [...products].sort((a, b) => (!!a.discontinued - !!b.discontinued) || key(a) - key(b));
}

/** 가격 정렬상 1위(판매 중만). 재작성 후보 판단용 */
export function cheapestId(products) {
  const hasUnit = products.filter((p) => p.unitPrice).length >= 2;
  const live = sortTableRows(products, hasUnit).filter((p) => !p.discontinued);
  return live.length ? String(live[0].productId) : null;
}

/**
 * DB products 행 → 데이터 파일 항목. 같은 상품 번호가 여러 채널에 있으면 naver_brand_connect 를 쓴다.
 * @param {Array<{product_id, price_numeric, status, channel?}>} rows
 * @param {string} day 확인일(YYYY-MM-DD, 생성한 날 한국 날짜)
 */
export function entriesFromRows(rows, day) {
  const out = {}; const ch = {};
  for (const r of rows || []) {
    const id = String(r.product_id);
    if (out[id] && ch[id] === 'naver_brand_connect') continue;
    const status = ['ON', 'OFF', 'BLOCKED'].includes(r.status) ? r.status : null;
    if (!status) continue;
    const e = { status, checkedAt: day };
    const p = validPrice(r.price_numeric);
    if (p) e.price = p;
    out[id] = e; ch[id] = r.channel || null;
  }
  return out;
}

/**
 * CON-23 (12/29): 이름과 상세가 서로 다른 상품(src/data/mixed_products.json)은 사진·구매 버튼이 다른 상품 것이라 BLOCKED 로 바꿔 표·카드·추천에서 뺀다.
 * @param {Record<string, {status: string}>} prices entriesFromRows 결과(고치지 않는다)
 * @param {string[]} ids 뒤섞인 상품 번호
 */
export function blockMixed(prices, ids) {
  const out = { ...prices };
  for (const id of ids || []) if (out[id]) out[id] = { ...out[id], status: 'BLOCKED' };
  return out;
}

/** 여행 비교 글용(TRV-03): 꺼졌거나 차단된 상품만, 가격 없이 */
export const endedOnly = (entries) => Object.fromEntries(Object.entries(entries).filter(([, e]) => e.status !== 'ON').map(([id, { status, checkedAt }]) => [id, { status, checkedAt }]));
