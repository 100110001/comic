import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { chapter, chapters, pagesPer, totalPages } from "./catalog";
import { readingMode, useApp } from "./state";

type Position = { page: number; fraction: number };

// 图片顶部按页码排序。定位时只检查当前滚动区域中的图片，忽略末尾操作区。
function positionAt(node: HTMLElement, firstPage: number, atEnd = false): Position {
  const list = node.querySelector(".stream")!.children;
  let low = 0,
    high = list.length - Number(list[list.length - 1].classList.contains("streamEnd"));
  if (atEnd) low = high - 1;
  while (low + 1 < high) {
    const mid = (low + high) >>> 1;
    if ((list[mid] as HTMLElement).offsetTop <= node.scrollTop + 1) low = mid;
    else high = mid;
  }
  const image = list[low] as HTMLElement;
  return {
    page: firstPage + low,
    fraction: Math.max(0, Math.min(1, (node.scrollTop - image.offsetTop) / image.offsetHeight)),
  };
}

export function useReader() {
  const {
    route,
    settings,
    mobile,
    library,
    update,
    saveReading,
    checkpoint,
    notify,
    setToast,
    root,
    scenario,
    retry,
  } = useApp();
  const [id, setId] = useState(route.id);
  const initialPage = Math.max(0, Math.min(route.page, totalPages(route.id) - 1));
  const [page, setPage] = useState(initialPage);
  const [fallbackOnly, setFallbackOnly] = useState(
    route.resume && (initialPage !== route.page || scenario === "position-missing"),
  );
  const [panel, setPanel] = useState(false);
  const [bar, setBar] = useState(false);
  const [zoom, scale] = useState(100);
  const [firstLoaded, setFirst] = useState(chapter(route.id, initialPage));
  const [lastLoaded, setLast] = useState(firstLoaded);
  const [jump, setJump] = useState(0);
  const [bottom, setBottom] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pages = useRef<HTMLDivElement>(null);
  const position = useRef<Position>({
    page: initialPage,
    fraction: route.resume && !fallbackOnly ? (library.fractions?.[route.id] ?? 0) : 0,
  });
  const anchor = useRef(position.current);
  const center = useRef(0.5);
  const lastTop = useRef(0);
  const viewport = useRef({ width: 0, height: 0 });
  const dirty = useRef(false);
  const started = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const mode = readingMode(settings, mobile);
  const stream = mode === 3;
  const spread = mode === 2 ? 2 : 1;
  const direction = settings.direction ? -1 : 1;
  const count = chapters(id),
    size = pagesPer(id),
    total = totalPages(id);
  const current = chapter(id, page),
    offset = page % size;
  const failed = scenario === "chapter-error" || scenario === "chapter-empty";
  const directoryError = scenario === "directory-error";
  const nextError = scenario === "next-error";
  const first = mobile && stream ? firstLoaded : current;
  const last = mobile && stream ? lastLoaded : current;
  const atEnd =
    !fallbackOnly &&
    !failed &&
    !directoryError &&
    current === count - 1 &&
    (stream ? bottom : page + spread >= total && (!settings.fit || bottom));
  const index = route.sequence.indexOf(id);
  const prev = route.sequence[index - 1],
    next = route.sequence[index + 1];

  // 进入详情或预览第一页不清除新章，阅读到书末和手动标记已读分别处理。
  useEffect(() => {
    if (started.current && atEnd && !library.seen.includes(id))
      update((book) => ({ seen: [...book.seen, id] }));
  }, [atEnd, id, library.seen, update]);

  function save(done = false) {
    clearTimeout(timer.current);
    if (failed || (!dirty.current && !done)) return true;
    const pos = position.current;
    // 桌面滚到底可能同一帧就换书，必须在换书前记录已读到末尾。
    const node = pages.current;
    const reachedEnd =
      stream &&
      !directoryError &&
      pos.page === total - 1 &&
      node &&
      node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
    const ok = saveReading({
      recent: [id, ...library.recent.filter((book) => book !== id)],
      progress: { ...library.progress, [id]: pos.page },
      fractions: { ...library.fractions, [id]: pos.fraction },
      ...(done ? { done: [...new Set([...library.done, id])] } : {}),
      ...(done || reachedEnd ? { seen: [...new Set([...library.seen, id])] } : {}),
    });
    if (ok) started.current = true;
    dirty.current = !ok;
    setSaveError(!ok);
    const message = "阅读进度无法保存在本机，请重试";
    if (ok && saveError) setToast((old) => (old?.message === message ? undefined : old));
    if (!ok && !panel) notify(message, () => checkpoint.current?.(), "重试");
    return ok;
  }
  useLayoutEffect(() => {
    checkpoint.current = () => save();
    return () => {
      checkpoint.current = null;
    };
  });
  useEffect(() => {
    function flush() {
      checkpoint.current?.();
    }
    function visibility() {
      if (document.hidden) flush();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", flush);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [checkpoint]);

  // 找不到原图时只预览候选页。切换布局、缩放或直接退出均保留旧断点。
  useEffect(() => {
    if (fallbackOnly) notify("当前版本找不到原位置，已保留断点。翻页或在阅读设置中确认后保存");
  }, [fallbackOnly]);

  function acceptPosition() {
    if (fallbackOnly) {
      setFallbackOnly(false);
      if (scenario === "position-missing") retry();
    }
    dirty.current = true;
  }
  function confirmPosition() {
    acceptPosition();
    save();
  }
  function finish() {
    if (atEnd && save(true)) notify("已标记读完");
  }
  function resetChapter(c: number) {
    setFirst(c);
    setLast(c);
    setBottom(false);
    center.current = 0.5;
  }
  function seek(value: number) {
    const changed = position.current.page !== value || position.current.fraction !== 0;
    position.current = anchor.current = { page: value, fraction: 0 };
    setPage(value);
    setJump((n) => n + 1);
    if (changed || fallbackOnly) confirmPosition();
  }
  // 目录与切章按钮重新打开目标章。章内跳页保留手机已加载的前后章节。
  function goChapter(c: number) {
    if (directoryError || c < 0 || c >= count) return;
    if (failed) retry();
    resetChapter(c);
    seek(c * size);
    setPanel(false);
  }
  function go(value: number) {
    if (failed || value < current * size || value >= (current + 1) * size) return;
    seek(value);
  }
  function switchBook(book: number | undefined) {
    if (book === undefined || !save()) return;
    if (scenario === "book-error") {
      notify("切换漫画失败，请重试");
      retry();
      setPanel(false);
      return;
    }
    if (failed || directoryError) retry();
    setFallbackOnly(false);
    started.current = false;
    position.current = anchor.current = { page: 0, fraction: 0 };
    setId(book);
    setPage(0);
    resetChapter(0);
    setJump((n) => n + 1);
    setPanel(false);
  }
  function advance() {
    if (directoryError || failed) return;
    if (current < count - 1) goChapter(current + 1);
    else switchBook(next);
  }
  function turn(step: number) {
    if (failed) return;
    if (step > 0) {
      if (offset + spread < size) go(page + spread);
      else advance();
    } else if (offset > 0) go(page - Math.min(offset, spread));
    else goChapter(current - 1);
  }
  function append() {
    if (directoryError || last >= count - 1) return;
    if (nextError) retry();
    setLast((old) => Math.max(old, last + 1));
  }
  function overscroll() {
    if (!mobile || !stream || failed || directoryError || panel || (nextError && last < count - 1))
      return;
    if (last < count - 1) append();
    else switchBook(next);
  }
  function setZoom(value: number | ((current: number) => number)) {
    if (!stream) return;
    // 同一帧内可能收到多次滚轮事件，每次都以最新比例为基准。
    scale((current) => {
      const target = typeof value === "function" ? value(current) : value;
      const next = Math.max(50, Math.min(300, target));
      return Math.abs(next - current) >= 0.1 ? next : current;
    });
  }
  function measureEnd(node: HTMLElement) {
    if (stream) {
      const end = node.querySelector<HTMLElement>('[data-page="' + (total - 1) + '"]');
      setBottom(
        !!end && end.offsetTop + end.offsetHeight <= node.scrollTop + node.clientHeight + 1,
      );
    } else {
      const slots = node.querySelectorAll<HTMLElement>(".pageSlot");
      setBottom(
        slots.length > 0 &&
          Array.from(slots).every(
            (slot) => slot.scrollHeight - slot.clientHeight - slot.scrollTop <= 1,
          ),
      );
    }
  }
  function onSlotScroll(slot: HTMLElement) {
    if (!pages.current || stream || failed) return;
    measureEnd(pages.current);
    if (!fallbackOnly && slot.scrollTop > 0 && !dirty.current && library.progress[id] !== page) {
      position.current = { page, fraction: 0 };
      dirty.current = true;
      save();
    }
  }
  function onScroll() {
    const node = pages.current;
    if (!node || !stream || failed) return;
    // 浏览器先裁剪旧列表并触发 scroll，之后才报告窗口尺寸变化。忽略这次临时位置。
    if (
      node.clientWidth !== viewport.current.width ||
      node.clientHeight !== viewport.current.height
    )
      return;
    center.current = (node.scrollLeft + node.clientWidth / 2) / node.scrollWidth;
    // 写入 scrollTop 后的异步通知及纯横移都不是翻页操作。
    if (Math.abs(node.scrollTop - lastTop.current) < 0.5) return;
    const down = node.scrollTop > lastTop.current;
    lastTop.current = node.scrollTop;
    const remaining = node.scrollHeight - node.clientHeight - node.scrollTop;
    const end = remaining <= 1;
    const previous = position.current;
    anchor.current = positionAt(node, first * size);
    position.current = end ? positionAt(node, first * size, true) : anchor.current;
    setPage(position.current.page);
    measureEnd(node);
    acceptPosition();
    if (mobile && !nextError && !directoryError && remaining < 1000 && last < count - 1) append();
    if (
      !mobile &&
      down &&
      end &&
      !panel &&
      !directoryError &&
      (current < count - 1 || next !== undefined)
    ) {
      advance();
      return;
    }
    clearTimeout(timer.current);
    if (previous.page !== position.current.page) save();
    else timer.current = window.setTimeout(() => checkpoint.current?.(), 450);
  }

  // 只有显式跳转和布局变化才写滚动位置。自然滚动产生的页码更新不能反过来定位。
  useLayoutEffect(() => {
    const node = pages.current!;
    if (failed) return;
    function align() {
      viewport.current = { width: node.clientWidth, height: node.clientHeight };
      if (stream) {
        const target =
          anchor.current.page < first * size || anchor.current.page >= (last + 1) * size
            ? position.current
            : anchor.current;
        const image = node.querySelector<HTMLElement>('[data-page="' + target.page + '"]');
        if (!image) return;
        const end = node.querySelector<HTMLElement>(".streamEnd")?.offsetTop ?? node.scrollHeight;
        node.scrollTop = Math.min(
          image.offsetTop + image.offsetHeight * target.fraction,
          Math.max(0, end - node.clientHeight),
        );
        lastTop.current = node.scrollTop;
        node.scrollLeft = node.scrollWidth * center.current - node.clientWidth / 2;
        center.current = (node.scrollLeft + node.clientWidth / 2) / node.scrollWidth;
        if (
          mobile &&
          !directoryError &&
          !nextError &&
          node.scrollHeight - node.clientHeight - node.scrollTop < 1000 &&
          last < count - 1
        )
          append();
      }
      measureEnd(node);
    }
    align();
    const observer = new ResizeObserver(align);
    observer.observe(node);
    return () => observer.disconnect();
  }, [
    id,
    jump,
    mode,
    zoom,
    mobile,
    settings.fit,
    failed,
    directoryError,
    first,
    stream ? null : page,
  ]);

  return {
    id,
    page,
    pages,
    stream,
    spread,
    direction,
    size,
    total,
    count,
    current,
    offset,
    atEnd,
    fallbackOnly,
    confirmPosition,
    prev,
    next,
    first,
    last,
    go,
    goChapter,
    append,
    overscroll,
    advance,
    switchBook,
    turn,
    zoom,
    setZoom,
    panel,
    setPanel,
    bar,
    setBar,
    finish,
    onScroll,
    onSlotScroll,
    failed,
    directoryError,
    nextError,
    saveError,
    save,
    toLibrary: () => root("home", true),
  };
}
export type ReaderState = ReturnType<typeof useReader>;
