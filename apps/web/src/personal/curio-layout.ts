/** A card spans just enough grid rows for its photograph and caption. */
export function fitCurioCard(card: HTMLElement | null) {
  if (!card || !card.parentElement) return;
  const board = card.parentElement;
  const fit = () => {
    const styles = getComputedStyle(board);
    const unit = Number.parseFloat(styles.gridAutoRows);
    if (unit > 0)
      card.style.gridRowEnd = "span " + Math.ceil((card.getBoundingClientRect().height + Number.parseFloat(styles.columnGap)) / unit);
  };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(card);
  return () => observer.disconnect();
}
