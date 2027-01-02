import type { CSSProperties } from "react";
import { backgrounds, useApp } from "../model/state";
import { chapterTitle, displayName } from "../model/catalog";
import { useReader, type ReaderState } from "../model/reader";
import { useReaderGestures } from "../model/useReaderGestures";
import { Art, ratio, sourceWidth } from "../components/Art";
import { Tool, Icon, Status } from "../components/Controls";
import { ReaderPanel } from "../components/ReaderPanel";

function StreamEnd({ reader: r }: { reader: ReaderState }) {
  const { route, back, retry } = useApp();
  return (
    <div className="streamEnd">
      {r.directoryError ? (
        <button className="minor" onClick={retry}>
          重试加载目录
        </button>
      ) : r.last < r.count - 1 ? (
        <button className="minor" onClick={r.append}>
          {r.nextError ? "下一章加载失败，点击重试" : "继续向下阅读"}
        </button>
      ) : (
        <>
          已读完
          <button className="minor" onClick={r.finish}>
            标记本书已读
          </button>
          <button className="minor" onClick={back}>
            返回上一页
          </button>
          <button className="minor" onClick={r.toLibrary}>
            返回书库
          </button>
          {!!route.sequence.length && (
            <button
              className="minor"
              disabled={r.next === undefined}
              onClick={() => r.switchBook(r.next)}
            >
              下一本
            </button>
          )}
        </>
      )}
    </div>
  );
}
function Images({ reader: r }: { reader: ReaderState }) {
  const { settings, mobile, scenario, retry, route } = useApp();
  function leaf(page: number) {
    return (
      <div
        key={page}
        data-page={page}
        className="leaf"
        style={
          {
            "--ratio": ratio(r.id, page),
            "--actual": sourceWidth(r.id) / window.devicePixelRatio + "px",
          } as CSSProperties
        }
      >
        {scenario === "image-loading" ? (
          <div className="imageLoading" role="status">
            <Icon name="auto_stories_outlined" />
            正在加载图片
          </div>
        ) : scenario === "image-error" && r.id === route.id && page === route.page ? (
          <button className="imageRetry" onClick={retry}>
            <Icon name="broken_image" />
            点击重试
          </button>
        ) : (
          <Art id={r.id} page={page} />
        )}
      </div>
    );
  }
  if (r.stream)
    return (
      <div className="stream" style={{ "--zoom": r.zoom / 100 } as CSSProperties}>
        {Array.from({ length: (r.last - r.first + 1) * r.size }, (_, i) =>
          leaf(r.first * r.size + i),
        )}
        {mobile && <StreamEnd reader={r} />}
      </div>
    );
  const spread = Array.from({ length: r.spread }, (_, i) => {
    const page = r.page + i;
    return (
      <div
        key={[r.id, page, settings.fit].join("-")}
        className={"pageSlot " + ["contain", "wide", "actual"][settings.fit]}
        onScroll={(e) => r.onSlotScroll(e.currentTarget)}
      >
        {page < (r.current + 1) * r.size && leaf(page)}
      </div>
    );
  });
  return (
    <div className="spreadpage" style={{ "--n": r.spread } as CSSProperties}>
      {r.direction === 1 ? spread : spread.reverse()}
    </div>
  );
}

export function Reader() {
  const r = useReader();
  const gestures = useReaderGestures(r);
  const { settings, mobile, back, scenario, retry } = useApp();
  const open = () => r.setPanel(true);
  return (
    <div className="reader" style={{ "--canvas": backgrounds[settings.canvas] } as CSSProperties}>
      <div
        ref={r.pages}
        className={"pages" + (r.stream ? "" : " paged")}
        onScroll={r.onScroll}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!mobile) open();
        }}
        {...gestures}
      >
        {r.failed ? (
          <Status
            message={scenario === "chapter-error" ? "章节加载失败" : "本章暂无图片"}
            icon={scenario === "chapter-error" ? "cloud_off" : "photo_outlined"}
            retry={retry}
          />
        ) : (
          <Images reader={r} />
        )}
      </div>
      {mobile && r.bar && !r.panel && (
        <>
          <div className="readbar row">
            <Tool label="返回上一页" icon="arrow_back" onClick={back} />
            <div className="grow">
              <div className="ellipsis">{displayName(r.id)}</div>
              {!r.directoryError && (
                <small className="ellipsis">{chapterTitle(r.id, r.current)}</small>
              )}
            </div>
            <Tool label="菜单" icon="tune" onClick={open} />
            <Tool label="关闭控制层" icon="close" onClick={() => r.setBar(false)} />
          </div>
          {!r.stream && !r.failed && (
            <>
              <Tool
                className="pageTurn left"
                label={r.direction === 1 ? "上一页" : "下一页"}
                icon="chevron_left"
                onClick={() => r.turn(-r.direction)}
              />
              <Tool
                className="pageTurn right"
                label={r.direction === 1 ? "下一页" : "上一页"}
                icon="chevron_right"
                onClick={() => r.turn(r.direction)}
              />
            </>
          )}
        </>
      )}
      {!mobile && r.atEnd && !r.panel && (
        <button className="finishBook action" onClick={r.finish}>
          <Icon name="done" />
          标记已读
        </button>
      )}
      {r.panel && <ReaderPanel reader={r} />}
    </div>
  );
}
