export function cn(...inputs: (string | false | null | undefined)[]): string {
  return inputs.filter(Boolean).join(" ");
}

export function isSubPath(child: string, parent: string): boolean {
  const c = child.replace(/\/+$/, "") || "/";
  const p = parent.replace(/\/+$/, "") || "/";
  return p === "/" ? c.startsWith("/") : c === p || c.startsWith(p + "/");
}

export function noteStem(fileName: string): string {
  return fileName.replace(/\.(md|markdown|mdx|mdown|mkd)$/i, "") || fileName;
}

const naturalCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function compareNaturalNames(a: string, b: string): number {
  return naturalCollator.compare(a, b);
}

/** Sorts items by persisted custom order first, falling back to natural alphanumeric order for new items. */
export function sortByCustomOrder<T>(items: readonly T[], getName: (item: T) => string, order?: readonly string[]): T[] {
  const copy = [...items];
  if (!order || order.length === 0) {
    return copy.sort((a, b) => compareNaturalNames(getName(a), getName(b)));
  }
  const pos = new Map<string, number>();
  order.forEach((name, idx) => { if (!pos.has(name)) pos.set(name, idx); });
  return copy.sort((a, b) => {
    const na = getName(a), nb = getName(b);
    const ia = pos.get(na), ib = pos.get(nb);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return compareNaturalNames(na, nb);
  });
}

/** Moves or inserts `dragged` immediately `before` or `after` `target` in `list` without duplicates. */
export function reorderList(list: readonly string[], dragged: string, target: string, pos: "before" | "after"): string[] {
  if (dragged === target) return [...list];
  const without = list.filter((x) => x !== dragged);
  const idx = without.indexOf(target);
  if (idx < 0) return [...without, dragged];
  const insertAt = pos === "before" ? idx : idx + 1;
  return [...without.slice(0, insertAt), dragged, ...without.slice(insertAt)];
}

export function formatRelativeTime(ms: number, locale = "en"): string {
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) {
    if (locale === "zh-CN") return "刚刚";
    if (locale === "zh-TW") return "剛剛";
    if (locale === "ja") return "たった今";
    if (locale === "ko") return "방금";
    return "Just now";
  }
  try {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "always", style: "short" });
    const min = Math.floor(sec / 60);
    if (min < 60) return rtf.format(-min, "minute");
    const hr = Math.floor(min / 60);
    if (hr < 24) return rtf.format(-hr, "hour");
    const days = Math.floor(hr / 24);
    if (days < 7) return rtf.format(-days, "day");
  } catch { /* fallback below */ }
  return new Date(ms).toLocaleDateString(locale, { month: "short", day: "numeric" });
}
