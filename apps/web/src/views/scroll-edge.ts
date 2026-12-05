export function canScrollWithin(target: Element, limit: Element, direction: number, axis: "x" | "y") {
  for (let el: Element | null = target; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    const horizontal = axis === "x";
    if (/^(auto|scroll|overlay)$/.test(horizontal ? style.overflowX : style.overflowY)) {
      const end = horizontal ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
      const position = horizontal ? el.scrollLeft : el.scrollTop;
      if (end > 2 && (direction > 0 ? position < end - 2 : position > 2)) return true;
    }
    if (el === limit) break;
  }
  return false;
}
