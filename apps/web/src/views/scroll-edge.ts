export function canScrollWithin(target: Element, limit: Element, direction: number) {
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY)) {
      const bottom = el.scrollHeight - el.clientHeight;
      if (bottom > 2 && (direction > 0 ? el.scrollTop < bottom - 2 : el.scrollTop > 2)) return true;
    }
    if (el === limit) break;
  }
  return false;
}
