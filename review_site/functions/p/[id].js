// 상품 데이터 페이지 /p/{product_id}/ — product_pages 한 행을 review101 상세 구조로 그린다.
//   히어로(갤러리·칩·판정 문장·가격·평점·구매 확신도·해시태그·버튼) → 사도 되는 이유/구매 전 확인 → 추천/신중/리뷰 키워드
//   → 가격·배송 체크/스토어 정보 → 리뷰 기반 구매 판단(카드 묶음) + 옆(다른 후기 제품·제품 상세 정보)
//   리뷰 원문·사진(review101 "스토어 구매자 리뷰")은 수집하지 않으므로 없다.
import { getPage, cached } from '../../lib/db.js';
import { layout, esc, won, fmtN, img, stars, scoreRing, breadcrumbLd, notFound, html, movedTo, card, SITE, catHref, trustOf, riskOf, reasonsOf, verdictLine, buyLabel, wonShort, cntShort } from '../../lib/render.js';
import { priceValidUntil } from '../../lib/offer.js';
import { guideCard, aiBrief, pricePos } from '../../lib/guide_card.js';   // GROW-03: 비교 가이드 카드·핵심 요약(첫 화면·구매 버튼·head 는 그대로)

const PART_LABEL = { rating: ['평점', 40], reviews: ['리뷰 수', 25], price: ['같은 분류 가격', 20], attrs: ['리뷰 항목 만족', 15] };

// 12/16 REV-FUNNEL: 다른 주소로 보낼 때 유입 표시(utm)를 잃지 않게 붙인다. 허용 글자가 아니거나 긴 값은 버린다.
export function withUtm(to, params) {
  const u = new URL(to);
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) {
    const v = params.get(k);
    if (v && /^[a-z0-9._-]{1,60}$/i.test(v)) u.searchParams.set(k, v);
  }
  return u.href;
}

// 12/16 REV-FUNNEL: HEAD 는 받는 함수가 없어 404 였다 → GET 과 같은 상태·헤더에 본문만 비운다.
export async function onRequestHead(context) {
  const res = await onRequestGet(context);
  return new Response(null, { status: res.status, headers: res.headers });
}

export async function onRequestGet(context) {
  const { params, env, request } = context;
  const id = String(params.id || '').replace(/[^\d]/g, '');
  const url = new URL(request.url);
  if (!url.pathname.endsWith('/')) return Response.redirect(withUtm(`${url.origin}/p/${id}/`, url.searchParams), 301);
  return cached(context, async () => {
    const row = id ? await getPage(env, id) : null;
    if (!row) return notFound(env);
    if (row.published) return html(render(row, env));
    // 12/13 REV-07(PM 결재 B): 비공개 행 — 예전에는 전부 404 였다(수집 요청한 2,527개 중 329개가 404, 서치어드바이저 접근 불가 444).
    //   표시는 빌드(scripts/build_product_pages.mjs)가 data 안에 남긴다. 표시 없는 비공개 행(공개 전 물결·분류 태그 상품)은 그대로 404.
    const to = String(row.data?.moved || '');
    if (MOVED_OK.test(to)) return movedTo(withUtm(to, url.searchParams));
    if (row.data?.ended) return html(renderEnded(row, env));
    return notFound(env);
  });
}

// 옮긴 주소는 우리 글 주소 형식일 때만 따른다(DB 값이 잘못돼도 다른 곳으로 보내지 않는다).
const MOVED_OK = /^https:\/\/(?:(?:digital|food|style|family|life)\.)?shopping-log\.com\/blog\/[a-z0-9-]+\/$/;

// 판매중 목록에서 빠진 상품: 200 으로 남기되 "판매 링크를 제공하지 않는 상품" 안내가 먼저 보이고, 구매 버튼·/go/ 링크·구매 판정(점수·추천)은 싣지 않는다.
//   가격은 "마지막 확인 가격"으로만(현재 가격처럼 쓰지 않는다). 대안은 빌드가 판매 중인 같은 분류 상품으로 채워 둔 data.alts.
//   12/13 재작업(PM 결정): 모든 로봇 noindex,follow — 구매 버튼도 현재 가격도 없는 얇은 페이지 약 4천 개가 한꺼번에 색인되면
//   사이트 평가에 불리할 수 있다(본사이트 판매 종료 글 soft-dead 와 같은 처리). 목적은 옛 링크 방문자에게 404 대신 대안을 보여 주는 것.
//   빌드가 아는 것은 판매중 목록(status=ON)에 없다는 것뿐이라 "판매 종료"로 단정하지 않는다.
function renderEnded(row, env) {
  const d = row.data;
  const cats = d.cats || [];
  const leaf = d.leaf || '상품';
  const canonical = `${SITE.origin}/p/${row.product_id}/`;
  const listHref = cats.length ? catHref(cats) : '/category/';
  const since = /^\d{4}-\d{2}-\d{2}$/.test(String(d.ended)) ? d.ended : '';
  const title = `${row.name} — 판매 링크를 제공하지 않는 상품 | ${SITE.name}`;
  const description = `${row.name}은(는) 판매가 끝났거나 제휴 판매 대상에서 빠진 상품입니다. 판매 당시 리뷰 기록과 같은 ${leaf} 분류의 판매 중인 상품을 안내합니다.`.slice(0, 155);
  const alts = (d.alts || []).slice(0, 4);
  const body = `
<div class="detail-bar"><h2>판매 링크를 제공하지 않는 상품</h2><a class="btn btn-light btn-sm" href="${listHref}">← 목록으로</a></div>
<section class="kcard tint-orange"><h2 class="kh"><span class="kh-ic ic-orange">!</span>지금은 판매 링크를 제공하지 않는 상품입니다</h2>
  <p>이 상품은 ${since ? `${esc(since)} 확인 기준으로 ` : ''}판매가 끝났거나 제휴 판매 대상에서 빠져 구매 버튼을 내렸습니다. 아래 내용은 판매 당시 기록이며 가격·재고는 현재 정보가 아닙니다.</p>
  <p><a class="btn btn-primary" href="${listHref}">판매 중인 ${esc(leaf)} 보기</a></p>
</section>
<section class="kcard pd-hero">
  <div class="gal"><div class="gal-main-wrap${d.imgs?.[0] ? '' : ' gal-empty'}">${d.imgs?.[0] ? `<img class="gal-main" src="${esc(img(d.imgs[0], 640))}" alt="${esc(row.name)}" width="640" height="640">` : '상품 사진'}</div></div>
  <div class="pd-info">
    <div class="badges">${cats[0] ? `<a class="badge badge-primary" href="${catHref([cats[0]])}">${esc(cats[0])}</a>` : ''}${cats.length ? `<a class="badge badge-light" href="${listHref}">${esc(leaf)}</a>` : ''}<span class="badge badge-outline">판매 링크 없음</span></div>
    <h1>${esc(d.fullName || row.name)}</h1>
    ${d.brand ? `<p class="pd-brand">${esc(d.brand)}</p>` : ''}
    <p class="pd-kind">${esc(leaf)} · 판매 당시 기록</p>
    ${d.reviews ? `<div class="pd-rate">${d.rating ? `${stars(d.rating)}<b>${d.rating.toFixed(1)}</b>` : ''}<span>(${fmtN(d.reviews)}개 리뷰 · 판매 당시 스토어 기준)</span></div>` : ''}
    ${d.price ? `<p class="fine">마지막 확인 가격 ${won(d.price)}${d.checkedAt ? ` (${esc(d.checkedAt)} 기준)` : ''} — 현재 가격이 아닙니다.</p>` : ''}
  </div>
</section>
${alts.length ? `<section class="kcard"><h2 class="kh">같은 ${esc(leaf)} 판매 중인 상품</h2>
  <div class="pgrid" role="list">${alts.map((a) => card(a, 'ended_alt')).join('')}</div>
</section>` : ''}
${guideCard(d.guide, { ended: true })}${aiBrief(row.name, d, { ended: true })}
${d.attrs?.length ? `<section class="kcard"><h2 class="kh">판매 당시 구매자 리뷰 항목 평가</h2>
  <ul class="attrs">${d.attrs.map((a) => `<li><span class="a-l">${esc(a.label)}</span><span class="bar"><i style="width:${a.pct}%"></i></span><span class="a-v">"${esc(a.top)}" <b>${a.pct}%</b></span></li>`).join('')}</ul>
</section>` : ''}
${d.spec?.length ? `<section class="kcard"><h2 class="kh">제품 상세 정보</h2><dl class="kv kv-sm">${d.spec.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>` : ''}
<p class="back"><a class="btn btn-light" href="${listHref}">← 목록으로 돌아가기</a></p>`;
  return layout({ title, description, canonical, body, jsonld: [breadcrumbLd(cats, row.name, canonical)], noindex: true, env, nav: 'category', image: d.imgs?.[0] ? img(d.imgs[0], 640) : '' });
}

function render(row, env) {
  const d = row.data;
  const id = row.product_id;
  const canonical = `${SITE.origin}/p/${id}/`;
  const go = (pos) => `/go/${id}/?pos=${pos}`;
  const buy = (pos, label = buyLabel(id, d.discount), cls = 'btn btn-primary btn-buy') => `<a class="${cls}" href="${go(pos)}" rel="nofollow sponsored noopener" target="_blank">${label}</a>`;
  // 11/16: 리뷰 수 99,999 는 수집 상한값 — 제목에 "리뷰 99,999개 분석"으로 나가 지어낸 숫자처럼 보였다
  const title = `${row.name} 후기·장단점${d.reviews ? ` — 리뷰 ${d.reviews >= 99999 ? '10만+' : fmtN(d.reviews)}개 분석` : ''} | ${SITE.name}`;
  const description = `${d.summary} 맞는 사람·안 맞는 사람과 사기 전 확인할 것까지 정리.`.slice(0, 155);
  const trust = trustOf(d.reviews);
  const reasons = reasonsOf(d);
  const shortLabel = (s) => String(s).split(' — ')[0].replace(/ 분$/, ' 사람').replace(/분$/, '사람');
  const detail = (s) => String(s).split(' — ')[1] || '';

  const gallery = d.imgs.length ? `<div class="gal">
    <div class="gal-main-wrap"><img class="gal-main" id="gal-main" src="${esc(img(d.imgs[0], 640))}" alt="${esc(row.name)}" width="640" height="640" fetchpriority="high"><span class="gal-count" id="gal-count">1 / ${d.imgs.length}</span></div>
    ${d.imgs.length > 1 ? `<div class="gal-row">${d.imgs.slice(0, 5).map((u, i) => `<button type="button" class="gal-th${i === 0 ? ' on' : ''}" data-src="${esc(img(u, 640))}" data-i="${i + 1}" aria-label="사진 ${i + 1}"><img src="${esc(img(u, 300))}" alt="" loading="lazy" width="64" height="64" onerror="this.parentNode.remove()"></button>`).join('')}</div>` : ''}
  </div>` : '<div class="gal"><div class="gal-main-wrap gal-empty">상품 사진</div></div>';

  const hero = `<section class="kcard pd-hero">
  ${gallery}
  <div class="pd-info">
    <div class="badges">${d.cats[0] ? `<a class="badge badge-primary" href="${catHref([d.cats[0]])}">${esc(d.cats[0])}</a>` : ''}<a class="badge badge-light" href="${catHref(d.cats)}">${esc(d.leaf)}</a>${d.store ? `<span class="badge badge-violet">${esc(d.store)}</span>` : ''}<span class="badge badge-green">판매중</span></div>
    <h1>${esc(d.fullName || row.name)}</h1>
    ${d.brand ? `<p class="pd-brand">${esc(d.brand)}</p>` : ''}
    <p class="pd-kind">${esc(d.leaf)} 리뷰</p>
    <p class="pd-line">${esc(verdictLine(d.score))}</p>
    <div class="pd-price"><strong>${won(d.price)}</strong>${d.orig ? `<s>${won(d.orig)}</s>` : ''}${d.discount ? `<span class="off">${d.discount}% 할인</span>` : ''}</div>
    <div class="pd-rate">${d.rating ? `${stars(d.rating)}<b>${d.rating.toFixed(1)}</b>` : ''}<span>(${fmtN(d.reviews)}개 리뷰 · 스토어 기준)</span></div>
    <div class="conf"><div class="conf-score"><small>구매 확신도</small><b>${d.score}<em>점</em></b></div><div><span class="badge badge-primary">${esc(d.label)}</span><p>리뷰 신뢰도 ${trust} · 리스크 ${riskOf(d.score)}</p></div></div>
    ${d.keywords?.length ? `<p class="tags">${[d.brand, ...d.keywords].filter(Boolean).map((k) => `<span>#${esc(k)}</span>`).join('')}</p>` : ''}
    ${buy('hero')}
    <p class="fine">가격 기준일 ${esc(d.checkedAt)} · 제휴 링크(구매 시 수수료를 받을 수 있음)</p>
  </div>
</section>`;

  const decision = `<div class="g2">
  <section class="kcard tint-green"><h2 class="kh"><span class="kh-ic ic-green">✓</span>사도 되는 이유</h2>
    <ul class="dot-list">${reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>
  <section class="kcard tint-orange"><h2 class="kh"><span class="kh-ic ic-orange">!</span>구매 전 확인하세요</h2>
    <ul class="dot-list">${d.checks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    <p class="mini-chips">${d.checks.slice(0, 3).map((x) => `<span>${esc(x.split(/[와과(·,]/)[0].trim())}</span>`).join('')}</p></section>
</div>`;

  const posKw = [d.brand, ...(d.keywords || [])].filter(Boolean).slice(0, 5);
  const cautionKw = [...(d.attrs || []).filter((a) => a.pct < 70).map((a) => a.label), ...d.unfit.map((x) => shortLabel(x).replace(/(을\(를\)|에|이|가)? ?(중요하게 보는|민감한|중시하는|원하는|찾는|보고 고르는)?\s*사람$/, '').trim())].filter((x) => x && x.length <= 12).slice(0, 4);
  const fitGrid = `<div class="g3">
  <section class="kcard tint-blue"><h2 class="kh"><span class="kh-ic ic-blue">👍</span>이런 분께 추천</h2><ul class="dot-list">${d.fit.map((x) => `<li>${esc(shortLabel(x))}${detail(x) ? `<small>${esc(detail(x))}</small>` : ''}</li>`).join('')}</ul></section>
  <section class="kcard tint-red"><h2 class="kh"><span class="kh-ic ic-red">✋</span>이런 분은 신중하게</h2><ul class="dot-list">${d.unfit.map((x) => `<li>${esc(shortLabel(x))}${detail(x) ? `<small>${esc(detail(x))}</small>` : ''}</li>`).join('')}</ul></section>
  <section class="kcard tint-violet"><h2 class="kh"><span class="kh-ic ic-violet">#</span>리뷰 키워드</h2>
    <p class="kw-label kw-pos">긍정</p><p class="kw-chips pos">${(d.attrs || []).filter((a) => a.pct >= 70).map((a) => `<span>${esc(a.top)}</span>`).concat(posKw.map((k) => `<span>${esc(k)}</span>`)).slice(0, 6).join('') || '<span>평점 기준</span>'}</p>
    ${cautionKw.length ? `<p class="kw-label kw-neg">주의</p><p class="kw-chips neg">${cautionKw.map((k) => `<span>${esc(k)}</span>`).join('')}</p>` : ''}
  </section>
</div>`;

  const checkGrid = `<div class="g2">
  <section class="kcard"><h2 class="kh">가격·배송 체크</h2><dl class="kv">
    ${d.orig ? `<div><dt>상품가</dt><dd>${won(d.orig)}</dd></div>` : ''}
    <div><dt>${d.orig ? '할인가' : '판매가'}</dt><dd>${won(d.price)}</dd></div>
    ${d.leafMedian ? `<div><dt>같은 분류 중앙값</dt><dd>${won(d.leafMedian)}</dd></div>` : ''}
    <div><dt>배송비·무료배송 기준</dt><dd>스토어 확인</dd></div>
  </dl></section>
  <section class="kcard"><h2 class="kh">스토어 정보</h2><dl class="kv">
    <div><dt>스토어</dt><dd>${esc(d.store || d.brand || '-')}</dd></div>
    <div><dt>리뷰 신뢰도</dt><dd>리뷰 신뢰도 ${trust}</dd></div>
    <div><dt>총 리뷰</dt><dd>${fmtN(d.reviews)}개</dd></div>
    <div><dt>평균 평점</dt><dd>${d.rating ? d.rating.toFixed(1) : '정수 평점(표시 안 함)'}</dd></div>
  </dl></section>
</div>`;

  // 리뷰 기반 구매 판단 — review101 은 9개 카드(한 줄 정리·스펙·장점·단점·활용·배송·기준·결론·FAQ). 우리 데이터로 채울 수 있는 것만.
  const parts = Object.entries(PART_LABEL).map(([k, [label, max]]) => {
    const v = d.parts[k] ?? 0;
    return `<li><span>${label}</span><span class="bar"><i style="width:${Math.round((v / max) * 100)}%"></i></span><b>${v}<small>/${max}</small></b></li>`;
  }).join('');
  const jcards = [
    ['📋', `${esc(row.name)} 한 줄 정리`, `<p>${esc(d.summary)}</p>`],
    d.attrs.length ? ['💬', '구매자 리뷰 항목 평가', `<ul class="attrs">${d.attrs.map((a) => `<li><span class="a-l">${esc(a.label)}</span><span class="bar"><i style="width:${a.pct}%"></i></span><span class="a-v">"${esc(a.top)}" <b>${a.pct}%</b></span></li>`).join('')}</ul>`] : null,
    ['👍', '리뷰 기반 장점', `<ul class="dot-list">${reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`],
    ['⚠️', '단점 및 주의사항', `<ul class="dot-list">${d.unfit.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`],
    d.pricePct != null ? ['💰', '같은 분류 안 가격 위치', `<div class="pmap"><span class="pmap-track"><i style="left:${d.pricePct}%"></i></span><span class="pmap-l">싼 쪽</span><span class="pmap-r">비싼 쪽</span></div>
      <p>${esc(d.leaf)} ${fmtN(d.leafN)}개 중 <b>${pricePos(d)}</b>, 중앙값 ${won(d.leafMedian)}.</p>`] : null,
    ['🧮', '구매 점수 계산', `<ul class="parts">${parts}</ul><p class="muted"><a href="/about/">계산 방법</a> — 판매처·광고비는 반영하지 않습니다.</p>`],
    ['✅', '현명한 선택 기준', `<ol class="num-list">${d.checks.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`],
    ['🏁', '최종 결론', `<p><b>${esc(d.label)}</b> — ${esc(verdictLine(d.score))}</p>${buy('verdict')}`],
    ['❓', '자주 묻는 질문 (FAQ)', d.faq.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')],
  ].filter(Boolean);
  const judge = `<section class="kcard"><h2 class="kh">리뷰 기반 구매 판단</h2>
    <div class="jgrid">${jcards.map(([ic, h, b]) => `<section class="jcard"><h3><span aria-hidden="true">${ic}</span>${h}</h3>${b}</section>`).join('')}</div>
  </section>`;

  const others = d.alts?.length ? `<section class="kcard side-list"><h2 class="kh">같은 ${esc(d.leaf)} 다른 후기 제품</h2>
    ${d.alts.map((a) => `<a class="oth" href="/p/${esc(a.id)}/" data-pos="alt">${a.img ? `<img src="${esc(img(a.img, 300))}" alt="" loading="lazy" width="44" height="44" onerror="this.remove()">` : '<span class="oth-ph"></span>'}<span><b>${esc(a.name)}</b><small>구매 점수 ${a.score}점 · ${won(a.price)}</small></span></a>`).join('')}
  </section>` : '';
  const specSide = d.spec.length ? `<section class="kcard side-list"><h2 class="kh">제품 상세 정보</h2><dl class="kv kv-sm">${d.spec.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>` : '';

  // 11/8 한눈에 비교 — 이 상품 + 같은 분류 대안 3개. 상품명 칸 고정, 행마다 구매 버튼(pos=cmp / cmp_alt).
  //   위치: 11/17 판정(비교표 클릭 8일 1건)으로 A/B 종료, 결론 카드 묶음 아래 한 곳 고정(CON-05, PM 결재 12/7).
  const altRows = (d.alts || []).slice(0, 3);
  const cmpRow = (p, me) => `<tr${me ? ' class="me"' : ''}>
      <th scope="row" class="stick">${me ? `<span class="cmp-me">이 상품</span>` : `<a href="/p/${esc(p.id)}/">${esc(p.name)}</a>`}</th>
      <td class="n">${p.score ?? '-'}</td><td class="n">${wonShort(p.price)}</td><td class="n opt">${p.rating ? Number(p.rating).toFixed(1) : '-'}</td><td class="n">${cntShort(p.reviews)}</td>
      <td><a class="cmp-buy" href="/go/${esc(p.id)}/?pos=${me ? 'cmp' : 'cmp_alt'}" rel="nofollow sponsored noopener" target="_blank">확인</a></td></tr>`;
  const compare = altRows.length ? `<section class="kcard cmp" aria-labelledby="cmp-h"><h2 class="kh" id="cmp-h">같은 ${esc(d.leaf)} 한눈에 비교</h2>
  <div class="cmp-wrap"><table class="cmp-tbl">
    <thead><tr><th scope="col" class="stick">상품</th><th scope="col">점수</th><th scope="col">가격</th><th scope="col" class="opt">평점</th><th scope="col">리뷰</th><th scope="col"><span class="sr">구매</span></th></tr></thead>
    <tbody>${cmpRow({ id, name: row.name, score: d.score, price: d.price, rating: d.rating, reviews: d.reviews }, true)}${altRows.map((a) => cmpRow(a, false)).join('')}</tbody>
  </table></div>
  <p class="fine">점수는 평점·리뷰 수·같은 분류 가격·리뷰 항목 응답으로 계산 · 가격 기준일 ${esc(d.checkedAt)} · 확인 버튼은 제휴 링크</p>
</section>` : '';

  const body = `
<div class="detail-bar"><h2>상품 및 리뷰 분석 상세</h2><a class="btn btn-light btn-sm" href="${catHref(d.cats)}">← 목록으로</a></div>
<p class="disc-line">* 이 페이지의 구매 버튼은 네이버 쇼핑 커넥트 제휴 링크이며, 구매 시 일정액의 수수료를 받습니다.</p>
${hero}
${decision}
${fitGrid}
${checkGrid}
${aiBrief(row.name, d)}
<div class="detail-cols">
  <div>${judge}${compare}${guideCard(d.guide)}</div>
  <aside class="detail-side">${others}${specSide}</aside>
</div>
<p class="back"><a class="btn btn-light" href="${catHref(d.cats)}">← 목록으로 돌아가기</a></p>
<div class="sticky"><div class="sticky-in">${d.price ? `<span class="sticky-price">${won(d.price)}<small>${esc(d.checkedAt)} 기준</small></span>` : ''}${buy('sticky', buyLabel(id, d.discount, true))}</div></div>
<script>(function(){var m=document.getElementById('gal-main'),c=document.getElementById('gal-count');document.querySelectorAll('.gal-th').forEach(function(b){b.addEventListener('click',function(){m.src=b.dataset.src;if(c)c.textContent=b.dataset.i+' / '+c.textContent.split('/')[1].trim();document.querySelectorAll('.gal-th.on').forEach(function(x){x.classList.remove('on')});b.classList.add('on')})})})();</script>`;

  const jsonld = [
    breadcrumbLd(d.cats, row.name, canonical),
    // 11/8 Article → Product+Offer. AggregateRating 은 넣지 않는다 — 평점·리뷰 수가 우리 리뷰가 아니라 스토어 리뷰라
    //   구글 정책(다른 사이트 리뷰 집계 표시 금지) 위반 소지(대표 결정 11/8).
    {
      '@context': 'https://schema.org', '@type': 'Product', name: d.fullName || row.name, description,
      image: d.imgs.slice(0, 3).map((u) => img(u, 640)),
      ...(d.brand ? { brand: { '@type': 'Brand', name: d.brand } } : {}),
      category: d.cats.join(' > '),
      url: canonical,
      ...(d.price ? { offers: {
        '@type': 'Offer', price: d.price, priceCurrency: 'KRW', availability: 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/NewCondition', url: canonical, priceValidUntil: priceValidUntil(),   // 12/18 OPT-21: 그리는 날 + 30일(lib/offer.js)
        ...(d.store ? { seller: { '@type': 'Organization', name: d.store } } : {}),
      } } : {}),
    },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: d.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
  ];
  return layout({ title, description, canonical, body, jsonld, env, nav: 'category', image: d.imgs[0] ? img(d.imgs[0], 640) : '' });
}
