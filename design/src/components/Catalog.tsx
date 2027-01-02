import { useEffect, useState } from "react";
import {
  authors,
  authorId,
  cardTitle,
  displayName,
  chapters,
  totalPages,
  newChapters,
  chapterTitle,
  chapter,
  pagesPer,
} from "../model/catalog";
import { toggle, useApp } from "../model/state";
import { Art } from "./Art";
import { Icon, Tool, Status } from "./Controls";

export function Follow({ id }: { id: number }) {
  const { library, update, notify, route } = useApp();
  const author = authorId(id);
  const active = library.follows.includes(author);
  return (
    <Tool
      icon={active ? "star" : "star_border"}
      className={active ? "followed" : ""}
      label={active ? "取消收藏作者" : "收藏作者"}
      onClick={() => {
        update({ follows: toggle(library.follows, author) });
        if (active && route.view === "follows") notify("已取消收藏作者");
      }}
    />
  );
}

export function Tile({
  id,
  sequence,
  shelf = false,
}: {
  id: number;
  sequence?: number[];
  shelf?: boolean;
}) {
  const { library, update, notify, push, route, scenario } = useApp();
  const liked = library.fav.includes(id);
  const badge =
    liked && newChapters.has(id) && !library.seen.includes(id)
      ? "新章节"
      : library.done.includes(id)
        ? "已读"
        : "";
  function remove() {
    update({ fav: toggle(library.fav, id) });
    notify("已取消收藏", () =>
      update((current) => ({ fav: [id, ...current.fav.filter((book) => book !== id)] })),
    );
  }
  return (
    <article className="tile">
      <button className="book" onClick={() => push("detail", id, sequence)}>
        <span className="cover">
          {scenario === "no-cover" ? <Icon name="auto_stories_outlined" /> : <Art id={id} />}
          {badge && <span className="status">{badge}</span>}
        </span>
        <span className="metadata">
          <span className="caption ellipsis">{cardTitle(id)}</span>
          {!shelf && <span className="ellipsis">{authors[id] || "未知作者"}</span>}
          <span className="count ellipsis">
            {chapters(id)} 话 · {totalPages(id)} 页
          </span>
        </span>
      </button>
      {liked &&
        (shelf || route.view === "works" ? (
          <span className="row heart liked">
            <Icon name="favorite" />
          </span>
        ) : (
          <Tool className="heart liked" icon="favorite" label="取消收藏" onClick={remove} />
        ))}
    </article>
  );
}

export function Grid({
  ids,
  empty = "书库里还没有漫画",
  sequence = false,
}: {
  ids: number[];
  empty?: string;
  sequence?: boolean;
}) {
  const { scenario, retry, route } = useApp();
  if (scenario === "error") return <Status message="加载失败，请检查服务器连接" retry={retry} />;
  if (scenario === "loading")
    return (
      <section className="grid" aria-label="正在加载漫画">
        {Array.from({ length: 21 }, (_, i) => (
          <div className="tile skeleton" key={i}>
            <span className="cover" />
            <span className="metadata">
              <span className="caption" />
              <span />
              <span className="count" />
            </span>
          </div>
        ))}
      </section>
    );
  if (!ids.length || scenario === "empty")
    return (
      <Status
        message={empty}
        icon={
          route.view === "home" || route.view === "works"
            ? "auto_stories_outlined"
            : "inbox_outlined"
        }
      />
    );
  return (
    <section className="grid">
      {ids.map((id) => (
        <Tile key={id} id={id} sequence={sequence ? ids : undefined} />
      ))}
    </section>
  );
}

export function ContinueBar() {
  const { library, push, route, scenario } = useApp();
  const id = library.recent[0],
    page = library.progress[id];
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), 5000);
    return () => clearTimeout(timer);
  }, [id, page]);
  if (
    !visible ||
    page === undefined ||
    route.view !== "home" ||
    ["empty", "loading", "error"].includes(scenario ?? "")
  )
    return null;
  return (
    <button className="continue" onClick={() => push("reader", id, [], page)}>
      <span className="thumb">
        {scenario === "no-cover" ? <Icon name="image_not_supported" /> : <Art id={id} />}
      </span>
      <span className="grow">
        <small>继续阅读</small>
        <b className="ellipsis">{displayName(id)}</b>
        <small className="ellipsis">
          {chapterTitle(id, chapter(id, page))} · 第{(page % pagesPer(id)) + 1}页
        </small>
      </span>
      <Icon name="play_circle_fill" />
    </button>
  );
}
