import { Modal } from "./Modal";
import { useRef, useState } from "react";
import { chapterTitle, displayName } from "../model/catalog";
import { useApp } from "../model/state";
import type { ReaderState } from "../model/reader";
import { Icon, Range, Segments, Tool } from "./Controls";
import { ReadingChoices } from "../pages/Settings";

function Progress({ reader: r }: { reader: ReaderState }) {
  const { id, current, page, offset, count, total, go } = r;
  const size = r.failed ? 0 : r.size;
  const multi = count > 1 && !r.directoryError;
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState(false);
  function seek(value: number) {
    setError(value < 1 || value > size);
    if (value < 1 || value > size) return false;
    setDraft(undefined);
    go(current * size + value - 1);
    return true;
  }
  return (
    <>
      <div className="wrap spread">
        <div className="grow">
          <b className="chapterLabel">
            {r.directoryError ? "本话进度" : chapterTitle(id, current)}
          </b>
          {multi && (
            <small className="bookProgress">
              全书 {r.failed ? current * r.size : page + 1} / {total} 页
            </small>
          )}
        </div>
        <form
          className="pageField"
          onSubmit={(e) => {
            e.preventDefault();
            const field = e.currentTarget.querySelector("input")!;
            if (seek(Number(draft ?? offset + 1))) field.blur();
            else field.focus();
          }}
        >
          <input
            inputMode="numeric"
            placeholder="页码"
            aria-label="当前页码"
            disabled={!size}
            aria-invalid={error}
            value={size ? (draft ?? offset + 1) : 0}
            onChange={(e) => {
              setDraft(e.target.value.replace(/\D/g, ""));
              setError(false);
            }}
          />
          / {size}
          <button className="round" disabled={!size} aria-label="跳转到页码">
            <Icon name="arrow_forward" />
          </button>
        </form>
      </div>
      {error && <small id="pageError">请输入 1–{size}</small>}
      <div className="readSeek">
        {multi && (
          <Tool
            label="上一章"
            icon="chevron_left"
            disabled={!current}
            onClick={() => r.goChapter(current - 1)}
          />
        )}
        <Range
          label="章节进度"
          min={size ? 1 : 0}
          max={size}
          value={size ? offset + 1 : 0}
          change={seek}
        />
        {multi && (
          <Tool
            label="下一章"
            icon="chevron_right"
            disabled={current === count - 1}
            onClick={() => r.goChapter(current + 1)}
          />
        )}
      </div>
    </>
  );
}
export function ReaderPanel({ reader: r }: { reader: ReaderState }) {
  const { mobile, route, back, fullscreen, setFullscreen, scenario, retry } = useApp();
  const [selectedTab, setTab] = useState<number>();
  const tab = selectedTab ?? 0;
  const scroll = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  function switchTab(next: number) {
    if (tab === next) return;
    // 保留已折叠的进度区，避免把长目录的滚动距离带入阅读设置。
    if (scroll.current && progress.current)
      scroll.current.scrollTop = Math.min(scroll.current.scrollTop, progress.current.offsetHeight);
    setTab(next);
  }
  const close = () => r.setPanel(false);
  return (
    <Modal mode="overlay" className="drawer controls" label="阅读面板" onClose={close}>
      {(dismiss) => (
        <>
          <div className="panehead">
            <h2 className="ellipsis">{displayName(r.id)}</h2>
            {!mobile && (
              <Tool
                label={fullscreen ? "退出全屏" : "全屏"}
                icon={fullscreen ? "fullscreen_exit" : "fullscreen"}
                onClick={() => setFullscreen(!fullscreen)}
              />
            )}
            <Tool
              label={tab ? "关闭目录" : "关闭阅读设置"}
              icon="close"
              onClick={() => dismiss()}
            />
          </div>
          <div className="panelScroll" ref={scroll}>
            <div className="panelProgress" ref={progress}>
              <Progress key={r.id + "-" + r.current + "-" + Number(r.failed)} reader={r} />
            </div>
            <div className="paneTabs">
              <Segments
                label="阅读面板"
                items={["阅读设置", "章节目录"]}
                value={tab}
                change={switchTab}
                icons={["tune", "menu"]}
              />
              {tab === 1 && !r.directoryError && (
                <small className="directoryCount">共 {r.count} 章</small>
              )}
            </div>
            <div className="pane" key={tab} data-tab={selectedTab}>
              {tab && r.directoryError ? (
                <button className="action" onClick={retry}>
                  重试加载目录
                </button>
              ) : tab ? (
                <div className="directory">
                  {Array.from({ length: r.count }, (_, c) => (
                    <div className="indexrow" key={c}>
                      <button
                        aria-current={c === r.current ? "page" : undefined}
                        onClick={() => r.goChapter(c)}
                      >
                        <span className="grow ellipsis">{chapterTitle(r.id, c)}</span>
                        <small>{r.size} 张</small>
                        {c === r.current && <Icon name="check" />}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <ReadingChoices zoom={r.zoom} setZoom={r.setZoom} />
                  {r.fallbackOnly && !r.failed && (
                    <button className="minor" onClick={r.confirmPosition}>
                      使用当前页替换原断点
                    </button>
                  )}
                  {r.directoryError && (
                    <button className="minor" onClick={retry}>
                      重试加载目录
                    </button>
                  )}
                  {scenario === "sync" && (
                    <div className="wrap">
                      进度同步失败
                      <button className="minor" onClick={retry}>
                        <Icon name="refresh" />
                        重试
                      </button>
                    </div>
                  )}
                  {r.atEnd && (
                    <div className="wrap">
                      <button className="minor" onClick={r.finish}>
                        标记已读
                      </button>
                      <button className="minor" onClick={r.toLibrary}>
                        返回书库
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          {r.saveError && (
            <div role="alert" className="wrap saveError">
              阅读进度无法保存在本机，请重试
              <button className="minor" onClick={() => r.save()}>
                重试
              </button>
            </div>
          )}
          <div className={"footbar" + (route.sequence.length ? " sequence" : "")}>
            <button className="action" data-do="back" onClick={back}>
              <Icon name="arrow_back" />
              <span>退出阅读</span>
            </button>
            {!!route.sequence.length && (
              <div className="bookNav">
                <button
                  className="action"
                  disabled={r.prev === undefined}
                  onClick={() => r.switchBook(r.prev)}
                >
                  <Icon name="skip_previous_outlined" />
                  上一本
                </button>
                <button
                  className="action"
                  disabled={r.next === undefined}
                  onClick={() => r.switchBook(r.next)}
                >
                  下一本
                  <Icon name="skip_next_outlined" />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
