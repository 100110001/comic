import { Modal } from "../components/Modal";
import { useState } from "react";
import { RefreshList } from "../components/RefreshList";
import { Grid } from "../components/Catalog";
import { Choice, Icon, Status, Tool } from "../components/Controls";
import { age, authors, titles } from "../model/catalog";
import { defaults, useApp } from "../model/state";

const days = [0, 3, 7, 14, 30, 90];
function active(filters: typeof defaults) {
  return !!(filters.days || filters.state || filters.sort);
}

function Filters({ close }: { close: () => void }) {
  const { mobile, filters, setFilters, toTop } = useApp();
  const [draft, set] = useState(filters);
  function apply(value: typeof defaults) {
    setFilters(value);
    toTop();
  }
  return (
    <Modal className="drawer" mode={mobile ? "sheet" : "dialog"} label="排序和筛选" onClose={close}>
      {(dismiss) => (
        <>
          <div className="panehead">
            <h2>排序和筛选</h2>
            <Tool label="关闭" icon="close" onClick={() => dismiss()} />
          </div>
          <div className="pane stack">
            <form
              id="filters"
              onSubmit={(e) => {
                e.preventDefault();
                dismiss(() => apply(draft));
              }}
            >
              <div className="readerOptions filterBody">
                <Choice
                  label="排序"
                  items={["随便看看", "更新优先", "最近入库"]}
                  icons={["shuffle", "update", "library_books_outlined"]}
                  value={draft.sort}
                  change={(sort) => set({ ...draft, sort })}
                />
                <Choice
                  label="阅读状态"
                  items={["全部", "未读", "已读"]}
                  icons={["apps", "book_outlined", "done_all"]}
                  value={draft.state}
                  change={(state) => set({ ...draft, state })}
                />
                <Choice
                  label="更新范围"
                  items={days.map((n) => (n ? n + " 天" : "全部"))}
                  value={draft.days}
                  change={(index) => set({ ...draft, days: index })}
                />
              </div>
              <div className="row filterActions">
                <button
                  type="button"
                  className="action"
                  disabled={!active(filters) && !active(draft)}
                  onClick={() => dismiss(() => apply(defaults))}
                >
                  清空筛选
                </button>
                <button className="action solid grow">应用筛选</button>
              </div>
            </form>
          </div>
        </>
      )}
    </Modal>
  );
}

function History({ select }: { select: (word: string) => void }) {
  const {
    library: { history },
    update,
  } = useApp();
  return (
    <section className="history">
      <div className="row spread">
        <h2>搜索历史</h2>
        <button
          className="minor"
          disabled={!history.length}
          onClick={() => update({ history: [] })}
        >
          清空
        </button>
      </div>
      {history.length ? (
        <div className="historyItems">
          {history.map((word) => (
            <div className="row" key={word}>
              <Icon name="history" />
              <button className="grow ellipsis" onClick={() => select(word)}>
                {word}
              </button>
              <Tool
                icon="close"
                label={"删除历史：" + word}
                onClick={() => update({ history: history.filter((w) => w !== word) })}
              />
            </div>
          ))}
        </div>
      ) : (
        <Status message="输入关键字搜索漫画或作者" icon="search" />
      )}
    </section>
  );
}

export function Home() {
  const {
    mobile,
    route,
    back,
    push,
    filters,
    setFilters,
    library,
    update,
    shuffled,
    setOrder,
    searches,
    setSearches,
    toTop,
    retry,
  } = useApp();
  const [popup, setPopup] = useState("");
  const search = route.view === "search";
  const key = search ? "search" : "home";
  const { draft, query } = searches[key];
  const close = () => setPopup("");
  function submit(value: string) {
    const word = value.trim();
    if (word)
      update({ history: [word, ...library.history.filter((w) => w !== word)].slice(0, 20) });
    setSearches({ ...searches, [key]: { draft: word, query: word } });
    close();
    toTop();
  }
  const { state, sort, days: range } = search ? defaults : filters;
  const books = shuffled.filter(
    (id) =>
      (!query || (titles[id] + " " + authors[id]).toLowerCase().includes(query.toLowerCase())) &&
      (!state || library.done.includes(id) === (state === 2)) &&
      (!range || age(id) <= days[range]),
  );
  if (query && !sort) books.sort((a, b) => titles[a].localeCompare(titles[b], "zh-CN"));
  if (sort) books.sort((a, b) => (sort === 1 ? age(a) - age(b) : b - a));
  function refresh() {
    retry();
    toTop();
    if (!sort && !query) {
      const next = [...shuffled];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      setOrder(next);
    }
  }
  const input = (
    <form
      className="search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(draft);
        e.currentTarget.querySelector("input")?.blur();
      }}
    >
      <Icon name="search" />
      <input
        autoFocus={search}
        type="search"
        value={draft}
        placeholder="搜索漫画、作者…"
        aria-label="搜索漫画、作者"
        onChange={(e) => setSearches({ ...searches, [key]: { draft: e.target.value, query } })}
      />
      {!search && (
        <>
          <Tool label="搜索历史" icon="history" onClick={() => setPopup("history")} />
          {query && <Tool label="清空搜索" icon="close" onClick={() => submit("")} />}
          <button className="round" aria-label="搜索">
            <Icon name="arrow_forward" />
          </button>
        </>
      )}
    </form>
  );
  const history = <History select={submit} />;
  if (search)
    return (
      <>
        <header className="pageHeader route">
          <div className="topline">
            <Tool label="返回" icon="arrow_back" onClick={back} />
            {input}
            <Tool label="清空搜索" icon="close" onClick={() => submit("")} />
          </div>
          {query && (
            <>
              <div className="searchResults">
                <h1>搜索结果</h1>
                <small>
                  「{query}」 · {books.length} 本漫画
                </small>
              </div>
            </>
          )}
        </header>
        {query ? (
          <RefreshList refresh={refresh}>
            <Grid ids={books} empty="没有找到相关漫画" />
          </RefreshList>
        ) : (
          history
        )}
      </>
    );
  return (
    <>
      <header className="pageHeader homeBar">
        {(!mobile || draft || query) && (
          <>
            {query && (
              <div className="head">
                <h1>搜索结果</h1>
                <p className="sub">
                  “{query}” · {books.length} 部漫画
                </p>
              </div>
            )}
            {input}
          </>
        )}
        {(!mobile || (!draft && !query)) && (
          <div className="tools">
            {mobile ? (
              <Tool label="搜索" icon="search" onClick={() => push("search")} />
            ) : (
              <Tool
                label={query || sort ? "刷新结果" : "换一批"}
                icon="refresh"
                onClick={refresh}
              />
            )}
            {active(filters) && (
              <Tool
                label="清空筛选"
                icon="filter_alt_off_outlined"
                onClick={() => {
                  setFilters(defaults);
                  toTop();
                }}
              />
            )}
            <Tool
              label="排序和筛选"
              icon={active(filters) ? "filter_alt" : "filter_list"}
              onClick={() => setPopup("filter")}
            />
          </div>
        )}
      </header>
      <RefreshList refresh={refresh}>
        <Grid
          ids={books}
          sequence={!query && !state && !range}
          empty={
            state || range ? "没有符合条件的漫画" : query ? "没有找到相关漫画" : "书库里还没有漫画"
          }
        />
      </RefreshList>
      {popup === "history" && (
        <Modal className="historySheet" mode="sheet" label="搜索历史" onClose={close}>
          {(dismiss) => (
            <>
              <button
                type="button"
                className="historyHandle"
                aria-label="关闭搜索历史"
                onClick={() => dismiss()}
              />
              <History select={(word) => dismiss(() => submit(word))} />
            </>
          )}
        </Modal>
      )}
      {popup === "filter" && <Filters close={close} />}
    </>
  );
}
