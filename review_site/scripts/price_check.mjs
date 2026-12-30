// 가격 확인일 (REV-15a · TASK-075): "이 가격을 언제 확인했나"를 실제 비교 기록에서 뽑는다.
//   매일 06:10 판매 수집(앱 저장소 tools/sales_aside.mjs)이 네이버 쇼핑 커넥트 상품 목록과 DB 가격을 맞추고
//   _workspace/price_diff_날짜.json(비교)·price_plan_날짜.json(갱신 계획)을 남긴다. DB 행 수정일(updated_at)은
//   가격을 보지 않은 수정에도 바뀌므로 확인일로 쓰지 않는다.
//   결과: public/_data/price_check.json { date, no: [그날 확인되지 않은 상품 번호] } → 분류 화면(functions/c)이 읽는다.
//   product_pages 행에 넣지 않는 이유: 날짜는 매일 바뀌어 4.6만 행 쓰기와 IndexNow 대량 제출이 생긴다.
import fs from 'node:fs';
import path from 'node:path';

const WORKSPACES = [process.env.LIVE_REPO, 'E:/기타/새 폴더/shopping_connect', 'F:/기타/새 폴더/shopping_connect'].filter(Boolean).map((d) => path.join(d, '_workspace'));

/** 이 기록으로 확인 여부를 상품마다 가릴 수 있나. 목록을 다 못 읽었거나(anomaly), 번호를 남기지 않고 빠진 상품이 있으면 아니다. */
export const usable = (diff, plan) => diff?.anomaly === false && diff.invalidApi === 0 && Date.parse(diff.checked_at) > 0
  && Array.isArray(diff.not_in_api_ids) && plan?.date === diff.date
  && diff.mismatch === plan.update_rows?.length + plan.review?.length;   // 제외 목록이 있던 날(12/23~28)은 누가 빠졌는지 모른다

/** 확인되지 않은 상품 번호. products = 생성기가 읽은 판매중 상품 [{ product_id, price_numeric, updated_at }] */
export function unconfirmed(diff, plan, products) {
  const skip = new Set([...diff.not_in_api_ids, ...plan.review.map((r) => r.product_id)].map(String));   // 목록에 없음 · 50% 넘게 차이(자동 갱신 안 함)
  const updated = new Map(plan.update_rows.map(([id, , after]) => [String(id), Number(after)]));
  const at = Date.parse(diff.checked_at);
  return products.filter((p) => {
    const id = String(p.product_id), price = Number(p.price_numeric);
    if (!(price > 0) || skip.has(id)) return true;
    if (updated.has(id)) return price !== updated.get(id);   // 갱신값이 실제로 들어간 상품만 확인됨
    return !(Date.parse(p.updated_at) <= at);                // 비교 뒤에 생기거나 바뀐 행은 모른다
  }).map((p) => String(p.product_id));
}

/** 최근 7개 기록 중 쓸 수 있는 가장 새 것. 06:10 수집이 실패한 날은 전날 날짜가 그대로 나온다. */
export function latest(names, read) {
  const days = names.map((n) => /^price_diff_(\d{4}-\d{2}-\d{2})\.json$/.exec(n)?.[1]).filter(Boolean).sort().reverse();
  for (const d of days.slice(0, 7)) {
    try {
      const diff = JSON.parse(read(`price_diff_${d}.json`)), plan = JSON.parse(read(`price_plan_${d}.json`));
      if (diff.date === d && usable(diff, plan)) return { diff, plan };
    } catch { /* 없거나 깨진 기록은 건너뛴다 */ }
  }
  return null;
}

/** 화면이 읽을 파일을 쓴다. 기록을 못 찾으면 {} 를 써서 날짜 없이 나오게 한다(전날 파일을 남기지 않는다). 실패해도 배포를 막지 않는다. */
export function writePriceCheck(file, products, dirs = WORKSPACES) {
  try {
    const dir = dirs.find((d) => fs.existsSync(d));
    const rec = dir && latest(fs.readdirSync(dir), (n) => fs.readFileSync(path.join(dir, n), 'utf8'));
    const out = rec ? { date: rec.diff.date, no: unconfirmed(rec.diff, rec.plan, products) } : {};
    fs.writeFileSync(file, JSON.stringify(out));
    console.log(rec ? `가격 확인일 ${out.date} · 확인 안 된 상품 ${out.no.length}/${products.length}` : '가격 확인일 기록 없음 → 분류 화면은 날짜 없이 나간다');
  } catch (e) { console.log(`⚠️ 가격 확인일을 쓰지 못함: ${e.message}`); }
}
