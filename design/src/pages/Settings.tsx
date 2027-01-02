import { useRef, useState } from "react";
import { version } from "../../../version.json";
import { Choice, Icon, Range, Tool } from "../components/Controls";
import { options, backgrounds, readingMode, useApp, params } from "../model/state";

const latest = version.replace(/\d+$/, (n) => String(Number(n) + 1));
const wait = () => new Promise((resolve) => setTimeout(resolve, 600));
export function ReadingChoices({
  zoom,
  setZoom,
}: {
  zoom?: number;
  setZoom?: (value: number) => void;
}) {
  const { settings, mobile, configure } = useApp();
  return (
    <div className="readerOptions">
      <Choice
        label="阅读模式"
        items={options.mode}
        icons={[
          mobile ? "smartphone_outlined" : "desktop_windows_outlined",
          "crop_portrait",
          "menu_book_outlined",
          "view_day_outlined",
        ]}
        value={settings.mode}
        change={(mode) => configure({ mode })}
      />
      {readingMode(settings, mobile) === 3 ? (
        zoom &&
        setZoom && (
          <div>
            <div className="zoomrow">
              <h3 className="grow">画面缩放</h3>
              <Tool
                label="缩小"
                icon="remove"
                disabled={zoom <= 50}
                onClick={() => setZoom(zoom - 10)}
              />
              <output>{Math.round(zoom)}%</output>
              <Tool
                label="放大"
                icon="add"
                disabled={zoom >= 300}
                onClick={() => setZoom(zoom + 10)}
              />
              <Tool
                label="恢复默认大小"
                icon="restart_alt"
                disabled={zoom === 100}
                onClick={() => setZoom(100)}
              />
            </div>
            <Range label="画面缩放" min={50} max={300} step={5} value={zoom} change={setZoom} />
          </div>
        )
      ) : (
        <>
          <Choice
            label="翻页方向"
            items={options.direction}
            icons={["arrow_forward", "arrow_back"]}
            value={settings.direction}
            change={(direction) => configure({ direction })}
          />
          <Choice
            label="页面适配"
            items={options.fit}
            icons={["fit_screen_outlined", "swap_horiz", "aspect_ratio"]}
            value={settings.fit}
            change={(fit) => configure({ fit })}
          />
        </>
      )}
      <Choice
        label="阅读背景"
        items={options.canvas}
        swatches={backgrounds}
        value={settings.canvas}
        change={(canvas) => configure({ canvas })}
      />
    </div>
  );
}

function Server() {
  const { settings, configure, serverDraft, setServerDraft, scenario } = useApp();
  const [result, setResult] = useState("");
  const [tested, setTested] = useState("");
  const [busy, setBusy] = useState("");
  const task = useRef(0);
  async function run(save: boolean) {
    let url: URL;
    try {
      const input = serverDraft.trim();
      if (!/^https?:\/\/[^/?#\\]+\/?$/i.test(input)) throw Error();
      url = new URL(input);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.pathname !== "/" ||
        url.search ||
        url.hash ||
        url.username ||
        url.password
      )
        throw Error();
    } catch {
      setResult("请输入完整的 http:// 或 https:// 服务器地址");
      return;
    }
    const current = ++task.current;
    setBusy(save ? "save" : "test");
    setResult("");
    await wait();
    if (current !== task.current) return;
    setBusy("");
    if (save) {
      setResult(
        url.origin === settings.server
          ? "服务器地址未变化"
          : tested === url.origin
            ? "服务器地址已保存并验证"
            : "服务器地址已保存，尚未验证连接",
      );
      setServerDraft(url.origin);
      configure({ server: url.origin });
    } else {
      setTested(scenario === "offline" ? "" : url.origin);
      setResult(scenario === "offline" ? "连接测试失败" : "连接成功");
    }
  }
  return (
    <section className="box">
      <h2>
        <Icon name="dns_outlined" />
        漫画服务器
      </h2>
      <p className="sub">当前生效：{settings.server}</p>
      <form
        className="serverRow"
        onSubmit={(e) => {
          e.preventDefault();
          void run(true);
        }}
      >
        <input
          className="field grow"
          inputMode="url"
          autoCorrect="off"
          disabled={busy === "save"}
          aria-label="服务器地址"
          value={serverDraft}
          placeholder="http://192.168.1.100:8888"
          onChange={(e) => {
            task.current++;
            setBusy("");
            setResult("");
            setTested("");
            setServerDraft(e.target.value);
          }}
        />
        <div className="wrap">
          <button className="action" type="button" disabled={!!busy} onClick={() => run(false)}>
            {busy === "test" ? <span className="spinner" /> : <Icon name="wifi_tethering" />}
            {busy === "test" ? "测试中…" : "测试连接"}
          </button>
          <button className="action solid" disabled={!!busy}>
            {busy === "save" ? <span className="spinner" /> : <Icon name="save_outlined" />}
            {busy === "save" ? "保存中…" : "保存"}
          </button>
        </div>
      </form>
      <p className="sub" id="testResult" role="status">
        {result}
      </p>
    </section>
  );
}

function useUpdate() {
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState("");
  const [available, setAvailable] = useState(params.get("state") === "update");
  async function check(install = false) {
    setBusy(install ? "正在下载并准备安装…" : "正在检查更新…");
    await wait();
    setBusy("");
    if (install) setAvailable(false);
    setResult(install ? "已完成模拟更新" : available ? "发现新版本 v" + latest : "已是最新版本");
  }
  const download = (
    <button className="action solid" disabled={!!busy} onClick={() => check(true)}>
      <Icon name="download" />
      下载并更新
    </button>
  );
  return { busy, result, available, check, download };
}
function About() {
  const { busy, result, available, check, download } = useUpdate();
  return (
    <section className="box">
      <h2>
        <Icon name="info_outline" />
        关于
      </h2>
      <div className="wrap spread">
        <small>Comic v{version}</small>
        <div className="wrap">
          <button className="action solid" disabled={!!busy} onClick={() => check()}>
            {busy ? "检查中…" : "检查更新"}
          </button>
          <a
            className="minor"
            target="_blank"
            rel="noreferrer"
            href="https://github.com/100110001/comic/releases/latest"
          >
            <Icon name="open_in_new" />在 GitHub 打开
          </a>
        </div>
      </div>
      {busy ? (
        <progress />
      ) : (
        <p id="updateResult" role="status">
          {result || (available ? "发现新版本 v" + latest : "")}
        </p>
      )}
      {available && <div>{download}</div>}
    </section>
  );
}

export function UpdateGate() {
  const { scenario, retry, setTray } = useApp();
  const required = scenario === "required";
  const { busy, check } = useUpdate();
  return (
    <section className="gate stack">
      <Icon name="system_update" />
      <h1>{required ? "需要更新后继续使用" : "发现新版本"}</h1>
      <p>
        当前版本 v{version} · 最新版本 v{latest}
      </p>
      {required && <p>最低支持版本 v{latest}</p>}
      {busy && (
        <>
          {busy}
          <progress />
        </>
      )}
      <div className="wrap">
        <button
          className="action solid"
          disabled={!!busy}
          onClick={async () => {
            await check(true);
            retry();
          }}
        >
          <Icon name="download" />
          下载并更新
        </button>
        <button className="action" disabled={!!busy} onClick={() => check()}>
          重新检查
        </button>
        {!required && (
          <button className="minor" disabled={!!busy} onClick={retry}>
            稍后更新
          </button>
        )}
        <button className="minor" onClick={() => setTray("退出")}>
          退出应用
        </button>
      </div>
    </section>
  );
}

export function Settings() {
  const { settings, mobile, configure } = useApp();
  const drag = useRef(0);
  return (
    <>
      <header className="pageHeader">
        <div className="head">
          <h1>设置</h1>
        </div>
      </header>
      <div className="settingsContent">
        <section className="box">
          <h2>
            <Icon name="contrast_rounded" />
            {mobile ? "外观" : "外观与窗口"}
          </h2>
          <Choice
            label="主题模式"
            items={options.theme}
            icons={["desktop_windows_outlined", "light_mode_outlined", "dark_mode_outlined"]}
            value={settings.theme}
            change={(theme) => configure({ theme })}
          />
          {!mobile && (
            <button
              className="item tray"
              role="switch"
              aria-checked={settings.tray}
              onPointerDown={(e) => {
                drag.current = e.clientX;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onClick={(e) =>
                configure({
                  tray:
                    e.detail && Math.abs(e.clientX - drag.current) > 6
                      ? e.clientX > drag.current
                      : !settings.tray,
                })
              }
            >
              关闭后留在系统托盘
              <span className="track" />
            </button>
          )}
        </section>
        <section className="box">
          <h2>
            <Icon name="menu_book_outlined" />
            阅读设置<small>适用于所有漫画</small>
          </h2>
          <ReadingChoices />
        </section>
        <Server />
        <About />
      </div>
    </>
  );
}
