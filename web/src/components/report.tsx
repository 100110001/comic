import { bookPath } from "@/lib/browser-import";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import type { ReportPage, ReportRow } from "../../types";
import { loadReport, MaintenanceUnauthorized } from "@/lib/maintenance";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Choice } from "./workbench";
function Neighbors({ row }: { row: ReportRow }) {
  const [open, show] = useState(false);
  const [book, folder, chapter, ...extra] = row.file.split("/");
  if (
    folder !== "original" ||
    extra.length ||
    book !== row.book ||
    !chapter ||
    !row.before ||
    !row.after ||
    [book, chapter, row.before, row.after].some(
      (value) => !value || value === "." || value === ".." || /[\\/]/.test(value),
    )
  )
    return null;
  return (
    <div>
      <Button variant="outline" size="sm" aria-expanded={open} onClick={() => show(!open)}>
        {open ? "收起相邻图片" : "核对相邻图片"}
      </Button>
      {open && (
        <div className="grid grid-cols-2 gap-2 mt-2">
          {[row.before, row.after].map((file) => {
            const url = bookPath(book, chapter, file);
            return (
              <a
                key={file}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 text-sm underline"
              >
                <img
                  className="w-full max-h-96 object-contain bg-muted"
                  src={url}
                  alt={"相邻图片 " + file}
                />
                {file}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface Session {
  token: string;
  unauthorized: (error: MaintenanceUnauthorized) => void;
}
export function Report({
  id,
  session,
  actions,
}: {
  id: string;
  session: Session;
  actions?: (row: ReportRow) => React.ReactNode;
}) {
  const { token, unauthorized } = session;
  const [query, setQuery] = useState(""),
    [kind, setKind] = useState("all"),
    [page, setPage] = useState(1),
    [book, setBook] = useState("");
  const [result, setResult] = useState<{ data?: ReportPage; error?: string; key: string }>();
  const key = JSON.stringify([id, query, kind, page, book]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        page: String(page),
        q: query,
        book,
        kind: kind === "all" ? "" : kind,
      });
      void loadReport(id, token, params, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setResult({ data, key });
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (err instanceof MaintenanceUnauthorized) unauthorized(err);
          else setResult({ error: err.message, key });
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, token, unauthorized, query, kind, page, book, key]);
  const data = result?.key === key ? result.data : undefined;
  return (
    <div className="mt-4 space-y-3">
      <div className="flex gap-2 flex-wrap">
        <Input
          className="min-w-36 flex-1"
          maxLength={200}
          value={query}
          aria-label="搜索报告"
          placeholder="搜索书名或相对路径"
          onChange={(e) => {
            setPage(1);
            setQuery(e.target.value);
          }}
        />
        <Choice
          label="问题类型"
          value={kind}
          onChange={(v) => {
            setPage(1);
            setKind(v);
          }}
          options={{
            all: "全部类型",
            ...Object.fromEntries(
              (result?.data?.groups ?? []).map((g) => [g.kind, g.kind + " · " + g.count]),
            ),
          }}
        />
        {book && (
          <Button
            variant="outline"
            onClick={() => {
              setBook("");
              setPage(1);
            }}
          >
            全部漫画
          </Button>
        )}
      </div>
      {result?.key === key && result.error ? (
        <p role="alert">{result.error}</p>
      ) : !data ? (
        <output>读取报告…</output>
      ) : (
        <>
          <p className="muted">
            共 {data.total} 项 · 涉及 {data.books} 本 · 匹配 {data.matches} 项 · 本页{" "}
            {data.rows.length} 项
          </p>
          <div className="divide-y">
            {data.rows.map((row, index) => (
              <div className="space-y-1 py-3 break-all" key={index}>
                {row.book !== data.rows[index - 1]?.book && (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      className="h-auto whitespace-normal break-all text-left"
                      variant="link"
                      onClick={() => {
                        setBook(row.book);
                        setPage(1);
                      }}
                    >
                      {row.book}
                    </Button>
                    <Link
                      className="text-sm underline"
                      to={
                        "/library?keyword=" +
                        encodeURIComponent(row.book.replace(/^\[[^\]]+\]\s*/, ""))
                      }
                      target="_blank"
                      rel="noopener"
                    >
                      查看漫画
                    </Link>
                  </div>
                )}
                <p>
                  <strong>{row.kind}</strong>　{row.file}
                </p>
                {(row.before || row.after) && (
                  <p className="text-sm">
                    {row.before || "—"} → {row.after || "—"}
                  </p>
                )}
                <p className="muted">{row.advice}</p>
                {row.kind === "疑似缺页" && (
                  <Neighbors row={row} key={JSON.stringify([row.file, row.before, row.after])} />
                )}
                {actions?.(row)}
              </div>
            ))}
          </div>
          {data.pages > 1 && (
            <div className="pagination">
              <Button
                variant="outline"
                disabled={data.page === 1}
                onClick={() => setPage(data.page - 1)}
              >
                上一页
              </Button>
              {data.page} / {data.pages}
              <Button
                variant="outline"
                disabled={data.page >= data.pages}
                onClick={() => setPage(data.page + 1)}
              >
                下一页
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
