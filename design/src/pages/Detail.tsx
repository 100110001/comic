import { Modal } from "../components/Modal";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  authors,
  chapter,
  chapters,
  chapterTitle,
  displayName,
  pagesPer,
  titles,
  totalPages,
} from "../model/catalog";
import { toggle, useApp, useMedia } from "../model/state";
import { Art, ratio } from "../components/Art";
import { Follow } from "../components/Catalog";
import { Header, Icon, SkeletonBlock, Status, Tool } from "../components/Controls";

function Summary({ id, empty }: { id: number; empty: boolean }) {
  const { expanded, setExpanded, library, update, push, route, notify, scenario } = useApp();
  const liked = library.fav.includes(id),
    page = library.progress[id];
  const title = useRef<HTMLButtonElement>(null);
  const open = expanded.includes(id);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const node = title.current!;
    const observer = new ResizeObserver(() =>
      setLong(node.scrollHeight > 3 * parseFloat(getComputedStyle(node).lineHeight) + 1),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify("已复制" + label);
    } catch {
      notify("复制失败，请重试");
    }
  }
  return (
    <section className="workIntro">
      <span className="thumb">
        {scenario === "no-cover" ? <Icon name="menu_book_outlined" /> : <Art id={id} />}
      </span>
      <div className="summary">
        <h1>
          <button
            className={"copyName" + (open ? " expanded" : "")}
            ref={title}
            onClick={() => copy(titles[id], "漫画标题")}
          >
            {displayName(id)}
          </button>
        </h1>
        {long && (
          <button className="expandTitle" onClick={() => setExpanded(toggle(expanded, id))}>
            {open ? "收起" : "展开"}
          </button>
        )}
        <div className="wrap authorLink">
          {authors[id] ? (
            <>
              <button className="copyName ellipsis" onClick={() => copy(authors[id], "作者名")}>
                {authors[id]}
              </button>
              <button className="minor" onClick={() => push("works", id)}>
                看作品
                <Icon name="chevron_right" />
              </button>
              <Follow id={id} />
            </>
          ) : (
            "未知作者"
          )}
        </div>
        <div className="wrap bookStats">
          <span>
            <Icon name="auto_stories_outlined" />
            {empty ? 0 : chapters(id)} 话
          </span>
          <span>
            <Icon name="photo_library_outlined" />
            {empty ? 0 : totalPages(id)} 页
          </span>
          {!empty && page !== undefined && (
            <span>
              <Icon name="bookmark_outline" />
              上次读到第 {(page % pagesPer(id)) + 1} 页
            </span>
          )}
        </div>
      </div>
      <div className="wrap quickread">
        <button
          className="action solid"
          disabled={empty}
          onClick={() => push("reader", id, route.sequence, page)}
        >
          <Icon name="menu_book_outlined" />
          {empty ? "暂无章节" : page === undefined ? "开始阅读" : "继续阅读"}
        </button>
        <button
          className={"action" + (liked ? " liked" : "")}
          onClick={() => {
            update({ fav: toggle(library.fav, id) });
          }}
        >
          <Icon name={liked ? "favorite" : "favorite_border"} />
          {liked ? "取消收藏" : "收藏漫画"}
        </button>
      </div>
    </section>
  );
}

function ProgressReview({ id }: { id: number }) {
  const { library, update, retry } = useApp();
  const [open, setOpen] = useState(false);
  const local = library.progress[id] ?? 0;
  const remote = (local + pagesPer(id) + 1) % totalPages(id);
  const position = (page: number) =>
    chapterTitle(id, chapter(id, page)) + " 第 " + ((page % pagesPer(id)) + 1) + " 页";
  function resolve(page: number) {
    update({
      progress: { ...library.progress, [id]: page },
      // 服务器位置不沿用本机另一张图的页内偏移。
      ...(page !== local ? { fractions: { ...library.fractions, [id]: 0 } } : {}),
    });
    retry();
  }
  return (
    <>
      <Tool label="核对本机与服务器进度" icon="cloud_sync_outlined" onClick={() => setOpen(true)} />
      {open && (
        <Modal label="选择阅读进度" className="review" onClose={() => setOpen(false)}>
          {(dismiss) => (
            <>
              <h2>选择阅读进度</h2>
              <p>
                本机 · {position(local)}
                <br />
                服务器 · {position(remote)}
              </p>
              <div className="wrap">
                <button className="minor" onClick={() => dismiss()}>
                  稍后选择
                </button>
                <button className="minor" onClick={() => dismiss(() => resolve(remote))}>
                  采用服务器
                </button>
                <button className="action solid" onClick={() => dismiss(() => resolve(local))}>
                  保留本机
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}

function DetailSkeleton() {
  return (
    <div className="work skeleton detailLoading" role="status" aria-label="正在加载漫画">
      <section className="workIntro">
        <span className="thumb skeletonBlock" />
        <div className="summary">
          <SkeletonBlock width={260} height={28} />
          <SkeletonBlock width={160} height={16} />
          <SkeletonBlock width={148} height={24} />
        </div>
        <div className="wrap quickread">
          <SkeletonBlock width={104} height={32} />
          <SkeletonBlock width={104} height={32} />
        </div>
      </section>
      <SkeletonBlock width={110} height={24} />
      {Array.from({ length: 5 }, (_, index) => (
        <SkeletonBlock key={index} height={56} />
      ))}
    </div>
  );
}

export function Detail() {
  const {
    route: { id, sequence },
    push,
    library,
    reverse,
    setReverse,
    notify,
    scenario,
    retry,
    main,
    mobile,
  } = useApp();
  const tall = useMedia(mobile ? "(min-height:336px)" : "(min-height:368px)");
  const large = parseFloat(getComputedStyle(document.documentElement).fontSize) > 20;
  const compact = useMedia("(max-width:599px)") || large;
  const empty = scenario === "missing";
  const count = empty ? 0 : chapters(id);
  const list = Array.from({ length: count }, (_, i) => i);
  const desc = reverse.includes(id);
  if (desc) list.reverse();
  const current = chapter(id, library.progress[id]);
  const [opening, setOpening] = useState(false);
  const request = useRef<number | undefined>(undefined);
  useLayoutEffect(() => () => window.clearTimeout(request.current), []);
  function openDirectory() {
    if (opening) return;
    setOpening(true);
    request.current = window.setTimeout(() => {
      setOpening(false);
      notify("已请求在后端电脑打开漫画目录");
    }, 450);
  }
  if (scenario === "detail-loading" || scenario === "detail-error")
    return (
      <>
        <Header title="漫画详情" />
        {scenario === "detail-loading" ? (
          <DetailSkeleton />
        ) : (
          <Status message="加载失败" retry={retry} />
        )}
      </>
    );
  return (
    <>
      <Header title="漫画详情">
        <Tool
          label="在运行后端的电脑上打开漫画原文件夹"
          icon="folder_open_outlined"
          disabled={opening}
          onClick={openDirectory}
        />
        {scenario === "conflict" && <ProgressReview id={id} />}
      </Header>
      <div className={"work" + (tall && !large ? " pin" : "")}>
        <Summary id={id} empty={empty} />
        <div className="row indexhead">
          <h2>章节目录</h2>
          <small className="grow">{count} 话</small>
          {count > 1 && (
            <button
              className="minor"
              onClick={(e) => {
                setReverse(toggle(reverse, id));
                const node = main.current!;
                const intro = e.currentTarget.closest(".work")!.querySelector(".workIntro")!;
                const start =
                  intro.getBoundingClientRect().bottom +
                  16 -
                  node.querySelector("header")!.getBoundingClientRect().bottom;
                if (start < 0) node.scrollBy(0, start);
              }}
            >
              <Icon name={desc ? "arrow_downward" : "arrow_upward"} />
              {desc ? "倒序" : "正序"}
            </button>
          )}
        </div>
        {empty && <Status icon="inbox_outlined" message="暂无章节" />}
        {list.map((c) => {
          const page = c * pagesPer(id),
            name = chapterTitle(id, c);
          const saved = current === c && <span className="saved">上次读到这里</span>;
          return (
            <div className="indexrow" key={c}>
              <button
                aria-current={current === c ? "page" : undefined}
                onClick={() => push("reader", id, sequence, page, false)}
              >
                <span
                  className="fragment"
                  style={
                    { "--ratio": ratio(id, page), "--offset": id ? "-21%" : "-3%" } as CSSProperties
                  }
                >
                  {scenario === "image-error" ? (
                    <Icon name="image_outlined" />
                  ) : (
                    <Art id={id} page={page} />
                  )}
                </span>
                <span className="grow">
                  <b className="ellipsis">{name}</b>
                  <small>
                    {!/^第\s*[0-9０-９〇零一二三四五六七八九十百千万两]+\s*[话話章节回卷]/.test(
                      name,
                    ) && "第 " + (c + 1) + " 话 · "}
                    {pagesPer(id)} 张{compact && saved}
                  </small>
                </span>
                {!compact && saved}
                <Icon name={current === c ? "bookmark" : "chevron_right"} />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
