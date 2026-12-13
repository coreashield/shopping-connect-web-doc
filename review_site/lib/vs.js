// 비교 페이지 /vs/{A}-{B}/ 화면 — OPT-13 시범 300쪽 (12/3 PM 조건부 승인, 12/12 구현, 같은 날 문구 5건·짝 재배정). scripts/build_vs.mjs 가 정적 파일로 굽는다.
//   문장은 product_pages 숫자로만 만든다(생성 호출 0). 지어낸 단점·평점·"최저가" 없음, 평점이 없으면 "표시 안 함".
//   버튼 위치값은 vs_a·vs_b 만 쓴다(판정 스크립트가 이 값으로 센다). 버튼 문구는 A/B 를 섞지 않고 한 가지로 고정.
//   공용 style.css·render.js 는 건드리지 않는다 — /p 화면이 판정 창 끝까지 그대로여야 한다(PM 조건 3). 추가 모양은 아래 CSS 만.
import { layout, esc, won, fmtN, img, breadcrumb, catHref, SITE } from './render.js';

// 끄기 스위치 = 되돌리는 법. false 로 바꿔 병합하면 다음 06:10 빌드가 /vs 산출물을 지우고, 사이트맵 색인과 /c 비교 링크도 빠진다.
export const VS_ENABLED = true;

const CSS = `<style>.vs-tbl th,.vs-tbl td{white-space:normal!important;text-align:left!important;vertical-align:top!important}.vs-tbl .stick{min-width:5.5em!important;max-width:7em!important}
.vs-tbl thead th{font-size:14px!important;color:inherit!important;font-weight:600!important}.vs-tbl img,.vs-buy img{display:block;border-radius:8px;margin-bottom:8px;object-fit:cover}
.vs-ans{font-size:16px;line-height:1.7;margin:0}.vs-name{font-weight:600;margin:0 0 6px}.vs-price{font-size:20px;font-weight:700;margin:0 0 10px}</style>`;

export const vsPath = (a, b) => `/vs/${a.product_id}-${b.product_id}/`;

// 제목·문장용 짧은 이름: 24자 안 낱말 경계. 숫자로 시작하면 브랜드를 앞에 붙인다(제목 앞 숫자 조각 금지, OPT-15)
//   병명은 우리 문장에서 효능처럼 읽히고 행사·배송 조건은 끝났을 수 있어 뺀다(콘텐츠팀 12/12). 표의 상품명은 판매처 이름 그대로 둔다
const plain = (s) => s.replace(/^\((특별이벤트|N배송)\)\s*/, '').replace(/약 백내장|백내장|협착증|감기|아킬레스건염|당뇨|자세교정|점빼고|화상(?!\s?영어)|상처|목디스크|디스크(?= 복대)|알러지케어|알러지/g, '').replace(/\s+/g, ' ').trim() || s;
function brief(p) {
  const own = plain(p.name).replace(/^\d+년\s*전통\s+/, '');
  const name = /^\d/.test(own) && p.brand && !/^\d/.test(p.brand) && !own.includes(p.brand) ? `${p.brand} ${own}` : own;
  if (name.length <= 24) return name;
  const cut = name.slice(0, 25);
  return cut.slice(0, cut.lastIndexOf(' ') > 8 ? cut.lastIndexOf(' ') : 24).replace(/[\s,(+/&-]+$/, '');
}
export function names(a, b) {
  const x = brief(a), y = brief(b);
  return x === y ? [plain(a.name), plain(b.name)] : [x, y];
}
const reviewsText = (n) => (!n ? '확인 안 됨' : n >= 99999 ? '10만+개' : `${fmtN(n)}개`);   // 99,999 는 수집 상한값(11/16), 0 은 수집이 빈 값을 0 으로 바꾼 것

// 첫 문단 한 줄 답: 가격·리뷰 수·평점에서 실제로 앞서는 쪽만 말한다
export function answer(a, b) {
  const [na, nb] = names(a, b);
  const nameOf = (p) => (p === a ? na : nb);
  const cheap = a.price === b.price ? null : a.price < b.price ? a : b;
  const known = a.reviews > 0 && b.reviews > 0;   // 한쪽이라도 리뷰 수를 모르면 리뷰·평점은 비교하지 않는다
  const many = !known || a.reviews === b.reviews ? null : a.reviews > b.reviews ? a : b;
  const rated = !a.rating || !b.rating || a.rating === b.rating ? null : a.rating > b.rating ? a : b;
  const gap = cheap ? `${won(cheap.price)}, 상대보다 ${won(Math.abs(a.price - b.price))} 낮음` : '';
  if (!known) return cheap ? `가격을 먼저 보면 ${nameOf(cheap)}(${gap})입니다.` : `표시 판매가는 ${won(a.price)}으로 같습니다.`;
  let s;
  if (cheap && cheap === many) {
    const other = cheap === a ? b : a;
    s = `표시 판매가가 낮고 리뷰도 많은 쪽은 ${nameOf(cheap)}입니다(${gap}, 리뷰 ${reviewsText(cheap.reviews)}).`;
    if (rated === other) s += ` 평점은 ${nameOf(other)} 쪽이 ${other.rating.toFixed(1)}점으로 더 높습니다.`;
  } else {
    s = [cheap ? `가격을 먼저 보면 ${nameOf(cheap)}(${gap})` : `표시 판매가는 ${won(a.price)}으로 같고`, many ? `리뷰가 많은 쪽을 고르려면 ${nameOf(many)}(리뷰 ${reviewsText(many.reviews)})입니다.` : `리뷰 수는 ${reviewsText(a.reviews)}로 같습니다.`].join(cheap ? ', ' : ' ');
    if (rated) s += ` 평점은 ${nameOf(rated)} 쪽이 ${rated.rating.toFixed(1)}점으로 더 높습니다.`;
  }
  return s;
}

const place = (p) => (p.pricePct == null ? '-' : `${fmtN(p.leafN)}개 중 ${p.pricePct <= 50 ? `싼 쪽 ${Math.max(1, p.pricePct)}%` : `비싼 쪽 ${Math.max(1, 100 - p.pricePct)}%`}`);
// /p 전용 안내("아래 대안과 비교")와 "최저가" 낱말이 든 줄은 이 화면에 맞지 않아 뺀다
const caution = (p) => (p.unfit || []).filter((x) => !/^(구성·옵션이 다른|최저가)|리뷰 0개/.test(x));
const pic = (p, size) => (p.img ? `<img src="${esc(img(p.img, 300))}" alt="${esc(p.name)} 이미지" width="${size}" height="${size}" loading="lazy" decoding="async" onerror="this.remove()">` : '');

export function renderVs(a, b) {
  const [na, nb] = names(a, b);
  const ans = answer(a, b);
  const h1 = `${na} vs ${nb} 비교`;
  const lead = `${a.leaf} 두 상품 사이에서 고민하는 분께. `;
  const canonical = SITE.origin + vsPath(a, b);
  const rows = [
    ['표시 판매가', (p) => `<b>${won(p.price)}</b>`],
    ['표시 정가 대비', (p) => (p.discount ? `${p.discount}% 낮음` : '할인 표시 없음')],
    [`${a.leaf} 중 가격 위치`, place],
    ['평점(판매처)', (p) => (p.rating ? `${p.rating.toFixed(1)}점` : '표시 안 함')],
    ['리뷰 수', (p) => reviewsText(p.reviews)],
    ['구매 점수', (p) => `${p.score}점 · ${esc(p.label)}`],
    ['판매처', (p) => esc(p.store || p.brand || '-')],
    ['가격 확인일', (p) => esc(p.checkedAt || '-')],
  ];
  const checks = [...new Set([...(a.checks || []), ...(b.checks || [])])];
  const own = [[na, caution(a)], [nb, caution(b)]].filter(([, l]) => l.length);
  const buy = (p, n, pos) => `<section class="kcard vs-buy">${pic(p, 96)}<p class="vs-name"><a href="/p/${p.product_id}/">${esc(n)}</a></p><p class="vs-price">${won(p.price)}</p>
    <a class="btn btn-primary btn-buy" href="/go/${p.product_id}/?pos=${pos}" rel="nofollow sponsored noopener" target="_blank">네이버에서 현재 가격 확인하기</a>
    <p class="fine">가격 기준일 ${esc(p.checkedAt)} · 제휴 링크(구매 시 수수료를 받을 수 있음)</p></section>`;
  const body = `${CSS}
${breadcrumb(a.cats, '비교')}
<section class="page-head"><p class="eyebrow">${esc(a.leaf)} 비교</p><h1>${esc(h1)}</h1></section>
<p class="disc-line">* 이 페이지의 구매 버튼은 네이버 쇼핑 커넥트 제휴 링크이며, 구매 시 일정액의 수수료를 받습니다.</p>
<section class="kcard"><p class="vs-ans">${esc(ans)}</p><p class="fine">용량·수량·구성이 다르면 표시 판매가만으로 비교되지 않습니다. 가격 확인일: ${esc(na)} ${esc(a.checkedAt || '-')}, ${esc(nb)} ${esc(b.checkedAt || '-')}.</p></section>
<section class="kcard cmp" aria-labelledby="vs-h"><h2 class="kh" id="vs-h">한눈에 비교</h2>
  <div class="cmp-wrap"><table class="cmp-tbl vs-tbl">
    <thead><tr><th scope="col" class="stick">항목</th><th scope="col">${pic(a, 72)}${esc(a.name)}</th><th scope="col">${pic(b, 72)}${esc(b.name)}</th></tr></thead>
    <tbody>${rows.map(([k, f]) => `<tr><th scope="row" class="stick">${esc(k)}</th><td>${f(a)}</td><td>${f(b)}</td></tr>`).join('')}</tbody>
  </table></div>
  <p class="fine">점수는 <a href="/about/">공개된 계산식</a>으로 산출합니다.</p>
</section>
<section class="kcard tint-orange"><h2 class="kh"><span class="kh-ic ic-orange">!</span>구매 전 확인할 점</h2>
  <ul class="dot-list">${checks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
  ${own.map(([n, l]) => `<p class="vs-name">${esc(n)} — 이런 분은 신중하게</p><ul class="dot-list">${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}</section>
<div class="g2">${buy(a, na, 'vs_a')}${buy(b, nb, 'vs_b')}</div>
<p class="back"><a class="btn btn-light" href="${catHref(a.cats)}">← ${esc(a.leaf)} 전체 보기</a></p>`;
  return layout({
    title: `${h1} — 가격·평점·리뷰 | ${SITE.name}`,
    description: (lead + ans).length <= 155 ? lead + ans : (lead + ans.replace(/ 평점은 .*$/, '')).slice(0, 155),   // 넘치면 평점 문장을 통째로 뺀다
    canonical, body, nav: 'category', image: a.img ? img(a.img, 640) : '',
    jsonld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: h1, itemListElement: [a, b].map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE.origin}/p/${p.product_id}/`, name: p.name })) }],
  });
}

// 짝이 내려갔고 보낼 분류도 없을 때, 또는 배정에 없는 주소에 쓰는 404 (Pages 는 가장 가까운 폴더의 404.html 을 404 상태로 내보낸다)
export const renderVs404 = () => layout({
  title: `페이지를 찾을 수 없어요 | ${SITE.name}`, description: SITE.desc, noindex: true,
  body: '<section class="empty"><h1>지금은 볼 수 없는 비교예요</h1><p>두 상품 중 하나라도 이 사이트에서 내려가면 비교 페이지를 내립니다.</p><p><a class="btn btn-primary" href="/">다른 상품 보기</a></p></section>',
});
