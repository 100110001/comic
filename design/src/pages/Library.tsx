import { useLayoutEffect, useRef, useState } from "react";
import { authors, booksByAuthor } from "../model/catalog";
import { labels, libraryTabs, useApp } from "../model/state";
import { RefreshList } from "../components/RefreshList";
import { useHorizontalGesture } from "../model/useHorizontalGesture";
import { Follow, Grid, Tile } from "../components/Catalog";
import { Header, Icon, SkeletonBlock, Status, Tool } from "../components/Controls";

function Shelf({ id }: { id: number }) {
  const { push, scroll } = useApp();
  const shelf = useRef<HTMLDivElement>(null);
  const [bounds, set] = useState({ show: false, start: true, end: false });
  useLayoutEffect(() => {
    const node = shelf.current!;
    const key = "shelf-" + id;
    let restored = false;
    function measure() {
      if (!restored) {
        node.scrollLeft = scroll.current.get(key) ?? 0;
        restored = true;
      }
      scroll.current.set(key, node.scrollLeft);
      const { scrollWidth, scrollLeft, clientWidth } = node;
      set({
        show: clientWidth - 8 >= 600 && scrollWidth > clientWidth,
        start: scrollLeft < 1,
        end: scrollWidth - scrollLeft - clientWidth < 1,
      });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    observer.observe(node.firstElementChild!);
    node.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, [id, scroll]);
  function turn(step: number) {
    const node = shelf.current!;
    const gap = parseFloat(getComputedStyle(node).columnGap);
    const size = node.clientWidth - 8 + gap;
    node.scrollTo({
      left:
        (step > 0
          ? Math.floor((node.scrollLeft + 1) / size) + 1
          : Math.ceil((node.scrollLeft - 1) / size) - 1) * size,
      behavior: "smooth",
    });
  }
  const ids = booksByAuthor(id);
  return (
    <section className="profile">
      <div className="row profileHead">
        <button className="authorWorks" onClick={() => push("works", id)}>
          <span className="ellipsis">{authors[id]}</span>
          <small>
            {ids.length} 部作品
            <Icon name="chevron_right" />
          </small>
        </button>
        <Follow id={id} />
        {bounds.show && (
          <div className="row shelfNav">
            <Tool
              icon="chevron_left"
              label="向左滚动"
              disabled={bounds.start}
              onClick={() => turn(-1)}
            />
            <Tool
              icon="chevron_right"
              label="向右滚动"
              disabled={bounds.end}
              onClick={() => turn(1)}
            />
          </div>
        )}
      </div>
      <div ref={shelf} className="authorShelf">
        {ids.map((book) => (
          <Tile shelf key={book} id={book} />
        ))}
      </div>
    </section>
  );
}

export function Works() {
  const {
    route: { id },
    retry,
    toTop,
  } = useApp();
  const books = booksByAuthor(id);
  return (
    <>
      <Header
        title={
          <>
            {authors[id]}
            <small>{books.length} 部作品</small>
          </>
        }
      >
        <Follow id={id} />
        <Tool
          label="刷新作品"
          icon="refresh"
          onClick={() => {
            retry();
            toTop();
          }}
        />
      </Header>
      <Grid ids={books} empty="没有符合条件的作品" />
    </>
  );
}

type ShelfTab = (typeof libraryTabs)[number];

function LibraryList({ tab }: { tab: ShelfTab }) {
  const { library, scenario, retry } = useApp();
  const ids = library[tab];
  const empty = "暂无" + labels[tab];
  return (
    <RefreshList>
      <div className="library">
        {tab !== "follows" ? (
          <Grid ids={ids} empty={empty} />
        ) : scenario === "loading" ? (
          <section className="skeleton authorLoading" role="status" aria-label="正在加载书库">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="row" key={index}>
                <SkeletonBlock width={66} height={88} />
                <div className="grow">
                  <SkeletonBlock height={18} />
                  <SkeletonBlock width={120} height={12} />
                  <SkeletonBlock width={160} height={12} />
                </div>
              </div>
            ))}
          </section>
        ) : scenario === "error" ? (
          <Status message="加载失败" retry={retry} />
        ) : !ids.length || scenario === "empty" ? (
          <Status icon="inbox_outlined" message={empty} />
        ) : (
          ids.map((id) => <Shelf key={id} id={id} />)
        )}
      </div>
    </RefreshList>
  );
}

function moveIndicator(bar: HTMLElement, value: number) {
  const left = bar.children[Math.floor(value)] as HTMLElement;
  const right = bar.children[Math.ceil(value)] as HTMLElement;
  const progress = value % 1;
  const x = left.offsetLeft + (right.offsetLeft - left.offsetLeft) * progress;
  const width = left.offsetWidth + (right.offsetWidth - left.offsetWidth) * progress;
  bar.style.setProperty("--indicator-left", x + 16 + "px");
  bar.style.setProperty("--indicator-width", width - 32 + "px");
}

// 每个标签有独立的纵向滚动区。横向手势只移动列表，不移动标题和底栏。
function MobileLibrary() {
  const { tab, root, scroll } = useApp();
  const index = libraryTabs.indexOf(tab);
  const track = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; time: number } | null>(null);
  useHorizontalGesture(track, true);
  useLayoutEffect(() => {
    const bar = tabs.current!;
    const selected = bar.children[index] as HTMLElement;
    function position() {
      moveIndicator(bar, index);
      const center = selected.offsetLeft + (selected.offsetWidth - bar.clientWidth) / 2;
      bar.scrollLeft = center;
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(selected);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [index]);

  function finish() {
    start.current = null;
    const node = track.current!;
    delete tabs.current!.dataset.panning;
    moveIndicator(tabs.current!, index);
    node.style.removeProperty("transition");
    node.style.translate = -100 * index + "%";
  }

  return (
    <>
      <header className="pageHeader route">
        <h2>我的书库</h2>
        <div className="tabs" ref={tabs}>
          {libraryTabs.map((view) => (
            <button
              key={view}
              className={view === tab ? "current" : ""}
              aria-current={view === tab ? "page" : undefined}
              onClick={() => root(view)}
            >
              {labels[view]}
            </button>
          ))}
        </div>
      </header>
      <div
        className="libraryTrack"
        ref={track}
        style={{ translate: -100 * index + "%" }}
        onTouchStart={(e) => {
          if (e.touches.length !== 1 || (e.target as Element).closest(".authorShelf, button.round"))
            return;
          const touch = e.touches[0];
          start.current = { x: touch.clientX, y: touch.clientY, time: e.timeStamp };
        }}
        onTouchMove={(e) => {
          const origin = start.current;
          if (!origin) return;
          const node = e.currentTarget;
          const touch = e.touches[0];
          const dx = origin.x - touch.clientX,
            dy = origin.y - touch.clientY;
          if (e.touches.length !== 1 || Math.abs(dy) > Math.max(8, Math.abs(dx))) return finish();
          if (Math.abs(dx) < 6) return;
          const offset = Math.max(
            0,
            Math.min(libraryTabs.length - 1, index + dx / node.clientWidth),
          );
          tabs.current!.dataset.panning = "true";
          moveIndicator(tabs.current!, offset);
          node.style.transition = "none";
          node.style.translate = -100 * offset + "%";
        }}
        onTouchCancel={finish}
        onTouchEnd={(e) => {
          const origin = start.current;
          if (!origin) return;
          const dx = origin.x - e.changedTouches[0].clientX;
          const next = libraryTabs[index + Math.sign(dx)];
          const speed = Math.abs(dx) / Math.max(1, e.timeStamp - origin.time);
          finish();
          if (
            next &&
            (Math.abs(dx) > e.currentTarget.clientWidth / 2 || (Math.abs(dx) > 18 && speed > 0.4))
          )
            root(next);
        }}
      >
        {libraryTabs.map((view) => (
          <section
            key={view}
            className="libraryPage"
            inert={view !== tab}
            aria-label={labels[view]}
            onScroll={(e) => scroll.current.set(view, e.currentTarget.scrollTop)}
          >
            <LibraryList tab={view} />
          </section>
        ))}
      </div>
    </>
  );
}

export function Library() {
  const { mobile, tab } = useApp();
  return mobile ? <MobileLibrary /> : <LibraryList tab={tab} />;
}
