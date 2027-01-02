import { useRef, useState, type ComponentProps } from "react";
import { version } from "../../../version.json";
import { Choice, Icon, Range, Segments, Swatch, Tool } from "../components/Controls";
import { Modal } from "../components/Modal";
import { options, backgrounds, readingMode, useApp, params } from "../model/state";

const latest = version.replace(/\d+$/, (n) => String(Number(n) + 1));
const wait = () => new Promise((resolve) => setTimeout(resolve, 600));

// 复用同一幅山景，跟随系统时左右各显示一种主题。
function ThemePreview({ dark }: { dark: boolean }) {
  return (
    <svg viewBox="0 0 160 72" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="160" height="72" fill={dark ? "#272e40" : "#e3e9f1"} />
      {dark ? (
        <g fill="#eef2fb">
          <path d="M124 11a10 10 0 1 0 10 13 11 11 0 0 1-10-13" />
          <path d="M97 17h2v2h-2zM74 9h1v1h-1zM140 33h1v1h-1zM109 30h1v1h-1zM38 16h2v2h-2zM20 30h1v1h-1z" />
        </g>
      ) : (
        <circle cx="39" cy="22" r="10" fill="#fff" />
      )}
      <path
        d="M0 45 22 32 45 44 79 16 88 24 92 23 118 45 141 34 160 43V72H0Z"
        fill={dark ? "#48546c" : "#bcc9d8"}
      />
      <path
        d="M60 32 79 16 88 24 92 23 105 34 92 28 86 30 79 24 72 30 70 28Z"
        fill={dark ? "#818ba1" : "#fff"}
      />
      <path
        d="M0 40 25 50 44 43 91 61 132 42 143 44 160 36V72H0Z"
        fill={dark ? "#333d51" : "#94a5ba"}
      />
      <path d="M0 48 38 59 70 51 112 63 160 48V72H0Z" fill={dark ? "#161d2b" : "#66788e"} />
    </svg>
  );
}

function ThemePicker() {
  const { settings, configure } = useApp();
  return (
    <Segments
      label="主题模式"
      items={options.theme}
      value={settings.theme}
      change={(theme) => configure({ theme })}
      preview={(index) => (
        <span className="themePreview">
          {index !== 2 && <ThemePreview dark={false} />}
          {index !== 1 && <ThemePreview dark />}
          {settings.theme === index && <Icon name="check" />}
        </span>
      )}
    />
  );
}

function MobileChoice({
  label,
  items,
  value,
  change,
  icons,
  swatches,
}: ComponentProps<typeof Choice>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="preferenceRow" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
        <span className="row">
          {swatches && <Swatch colors={swatches} index={value} />}
          {items[value]}
          <Icon name="chevron_right" />
        </span>
      </button>
      {open && (
        <Modal className="choiceSheet" mode="sheet" label={label} onClose={() => setOpen(false)}>
          {(dismiss) => (
            <>
              <div className="panehead">
                <h2>{label}</h2>
                <Tool label="关闭" icon="close" onClick={() => dismiss()} />
              </div>
              <div className="pane">
                {items.map((item, index) => (
                  <button
                    key={item}
                    aria-pressed={index === value}
                    onClick={() => dismiss(() => change(index))}
                  >
                    {icons && <Icon name={icons[index]} />}
                    {swatches && <Swatch colors={swatches} index={index} />}
                    {item}
                    {index === value && <Icon name="check" />}
                  </button>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}

export function ReadingChoices({
  zoom,
  setZoom,
  compact = false,
}: {
  zoom?: number;
  setZoom?: (value: number) => void;
  compact?: boolean;
}) {
  const { settings, mobile, configure } = useApp();
  const Option = compact ? MobileChoice : Choice;
  return (
    <div className="readerOptions">
      <Option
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
          <Option
            label="翻页方向"
            items={options.direction}
            icons={["arrow_forward", "arrow_back"]}
            value={settings.direction}
            change={(direction) => configure({ direction })}
          />
          <Option
            label="页面适配"
            items={options.fit}
            icons={["fit_screen_outlined", "swap_horiz", "aspect_ratio"]}
            value={settings.fit}
            change={(fit) => configure({ fit })}
          />
        </>
      )}
      <Option
        label="阅读背景"
        items={options.canvas}
        swatches={backgrounds}
        value={settings.canvas}
        change={(canvas) => configure({ canvas })}
      />
    </div>
  );
}

function useServer() {
  const { settings, configure, serverDraft, setServerDraft, scenario } = useApp();
  const [result, setResult] = useState("");
  const [saved, setSaved] = useState("");
  const [tested, setTested] = useState("");
  const [busy, setBusy] = useState("");
  const task = useRef(0);
  function edit(value: string) {
    task.current++;
    setBusy("");
    setResult("");
    setSaved("");
    setTested("");
    setServerDraft(value);
  }
  async function run(save: boolean) {
    if (busy) return;
    if (!save) setResult("");
    setSaved("");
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
      const report = save ? setSaved : setResult;
      report("请输入完整的 http:// 或 https:// 服务器地址");
      return;
    }
    const current = ++task.current;
    setBusy(save ? "save" : "test");
    await wait();
    if (current !== task.current) return;
    setBusy("");
    if (save) {
      if (!configure({ server: url.origin })) {
        setSaved("服务器地址保存失败");
        return;
      }
      if (serverDraft !== url.origin) setResult("");
      setSaved(
        url.origin === settings.server
          ? "服务器地址未变化"
          : tested === url.origin
            ? "服务器地址已保存并验证"
            : "服务器地址已保存，尚未验证连接",
      );
      setServerDraft(url.origin);
    } else {
      setTested(scenario === "offline" ? "" : url.origin);
      setResult(scenario === "offline" ? "连接测试失败" : "连接成功");
    }
  }
  return { busy, result, saved, tested, run, edit };
}

function Server({ server }: { server: ReturnType<typeof useServer> }) {
  const { settings, serverDraft } = useApp();
  const { busy, result, saved, tested, run, edit } = server;
  return (
    <section className="box">
      <h2>
        <Icon name="dns_outlined" />
        漫画服务器
      </h2>
      <div className="preferenceBody">
        <form
          className="serverRow"
          onSubmit={(e) => {
            e.preventDefault();
            void run(true);
          }}
        >
          <label className="serverAddress">
            <input
              className="field grow"
              inputMode="url"
              autoCorrect="off"
              disabled={busy === "save"}
              aria-label="服务器地址"
              value={serverDraft}
              placeholder="http://192.168.1.100:8888"
              onChange={(e) => edit(e.target.value)}
            />
          </label>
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
        {serverDraft !== settings.server && <p className="sub">当前生效：{settings.server}</p>}
        {result && (
          <p className="sub" id="testResult" data-success={!!tested} role="status">
            {result}
          </p>
        )}
        {saved && (
          <p className="sub" role="status">
            {saved}
          </p>
        )}
      </div>
    </section>
  );
}

// 设置页和启动提示共用同一次模拟检查结果。
const notes = "优化阅读器缩放、章节切换和进度恢复。";
function useUpdate() {
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState("");
  const [available, setAvailable] = useState(
    ["update", "required"].includes(params.get("state") ?? ""),
  );
  async function check(install = false) {
    if (busy) return;
    setResult("");
    setBusy(install ? "正在下载并准备安装…" : "正在检查更新…");
    await wait();
    setBusy("");
    if (install) setAvailable(false);
    setResult(install ? "已完成模拟更新" : available ? "" : "已是最新版本");
  }
  return { busy, result, available, check };
}

// 主导航换页时保留测试结果、进行中的保存和更新状态。
export function useSettingsSession() {
  return { server: useServer(), update: useUpdate() };
}
type Session = ReturnType<typeof useSettingsSession>;

function About({ update }: { update: Session["update"] }) {
  const { busy, result, available, check } = update;
  return (
    <section className="box">
      <h2>
        <Icon name="info_outline" />
        关于
      </h2>
      <div className="preferenceBody">
        <div className="wrap spread aboutRow">
          <span>
            Comic <small>v{version}</small>
          </span>
          <div className="wrap">
            <button className="action tonal" disabled={!!busy} onClick={() => check()}>
              {busy === "正在检查更新…" ? "检查中…" : "检查更新"}
            </button>
            <a
              className="minor"
              target="_blank"
              rel="noreferrer"
              href="https://github.com/100110001/comic/releases/latest"
            >
              GitHub <Icon name="open_in_new" />
            </a>
          </div>
        </div>
        {busy && <progress aria-label={busy} />}
        {result && <p role="status">{result}</p>}
        {available && (
          <div className="updateNotes">
            <p>发现新版本 v{latest}</p>
            <p>{notes}</p>
            <button className="action solid" disabled={!!busy} onClick={() => check(true)}>
              <Icon name="download" />
              下载并更新
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function UpdateGate({ update }: { update: Session["update"] }) {
  const { scenario, retry, setTray } = useApp();
  const required = scenario === "required";
  const { busy, check } = update;
  return (
    <section className="gate stack">
      <Icon name="system_update" />
      <h1>{required ? "需要更新后继续使用" : "发现新版本"}</h1>
      <p>
        当前版本 v{version} · 最新版本 v{latest}
      </p>
      {required && <p>最低支持版本 v{latest}</p>}
      <p>{notes}</p>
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

export function Settings({ session }: { session: Session }) {
  const { settings, mobile, configure } = useApp();
  const drag = useRef(0);
  return (
    <div className="settingsContent" role="region" aria-label="设置">
      <section className="box">
        <h2>
          <Icon name="contrast_rounded" />
          {mobile ? "外观" : "外观与窗口"}
        </h2>
        <div className="preferenceBody">
          <ThemePicker />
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
              关闭窗口时最小化到托盘
              <span className="track" />
            </button>
          )}
        </div>
      </section>
      <section className="box">
        <h2>
          <Icon name="menu_book_outlined" />
          阅读设置<small>适用于所有漫画</small>
        </h2>
        <ReadingChoices compact={mobile} />
      </section>
      <Server server={session.server} />
      <About update={session.update} />
    </div>
  );
}
