export function getOnePagePrintScale(contentHeight: number, availableHeight: number): number {
  if (
    !Number.isFinite(contentHeight) ||
    !Number.isFinite(availableHeight) ||
    contentHeight <= 0 ||
    availableHeight <= 0
  ) {
    return 1;
  }

  return Math.min(1, availableHeight / contentHeight);
}
