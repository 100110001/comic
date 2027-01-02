import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { authors, booksByAuthor } from "../model/catalog";
import { labels, libraryTabs, useApp } from "../model/state";
import { RefreshList } from "../components/RefreshList";
import { useHorizontalGesture } from "../model/useHorizontalGesture";
import { Follow, Grid, Tile } from "../components/Catalog";
import { Header, Icon, SkeletonBlock, Status, Tool } from "../components/Controls";

function Shelf({ id }: { id: number }) {
  const { push, scroll, mobile } = useApp();
  const shelf = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; left: number } | null>(null);
  const dragged = useRef(false);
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
      <div
        ref={shelf}
        className="authorShelf"
        onPointerDown={(e) => {
          dragged.current = false;
          const node = e.currentTarget;
          if (
            mobile ||
            e.pointerType !== "mouse" ||
            e.button !== 0 ||
            node.scrollWidth <= node.clientWidth
          )
            return;
          drag.current = { pointer: e.pointerId, x: e.clientX, left: node.scrollLeft };
          // 保留普通点击的目标，拖出书架也能收到松开事件。
          (e.target as Element).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start || start.pointer !== e.pointerId) return;
          const dx = e.clientX - start.x;
          if (!dragged.current && Math.abs(dx) <= 6) return;
          dragged.current = true;
          e.currentTarget.dataset.dragging = "true";
          e.currentTarget.scrollLeft = start.left - dx;
        }}
        onLostPointerCapture={(e) => {
          if (drag.current?.pointer !== e.pointerId) return;
          drag.current = null;
          delete e.currentTarget.dataset.dragging;
        }}
        onClickCapture={(e) => {
          if (dragged.current && e.detail) e.stopPropagation();
        }}
      >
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

// 每个标签有独立的纵向滚动区。拖动时列表和指示线共用同一个小数页码。
function MobileLibrary() {
  const { tab, root, scroll } = useApp();
  const index = libraryTabs.indexOf(tab);
  const track = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; time: number } | null>(null);
  useHorizontalGesture(track, true);

  function finish() {
    start.current = null;
    const node = track.current!;
    delete tabs.current!.dataset.panning;
    tabs.current!.style.setProperty("--library-index", String(index));
    node.style.removeProperty("transition");
    node.style.translate = -100 * index + "%";
  }

  return (
    <>
      <header className="pageHeader">
        <div className="tabs" ref={tabs} style={{ "--library-index": index } as CSSProperties}>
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
          tabs.current!.style.setProperty("--library-index", String(offset));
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
