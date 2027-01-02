import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { WorkbenchLayout } from "@/components/layout";
import { routes } from "@/routes";

export default function App() {
  const { search, hash } = useLocation();
  return (
    <Routes>
      <Route element={<WorkbenchLayout />}>
        {routes
          .filter(({ path }) => path !== "/")
          .map(({ path }) => (
            <Route
              key={path}
              path={`${path}.html`}
              element={<Navigate replace to={{ pathname: path, search, hash }} />}
            />
          ))}
        {["tasks", "backups"].flatMap((section) =>
          [section, section + ".html"].map((path) => (
            <Route
              key={path}
              path={"/" + path}
              element={
                <Navigate
                  replace
                  to={{ pathname: "/import", search, hash: hash || "#" + section }}
                />
              }
            />
          )),
        )}
        {routes.map((route) => (
          <Route key={route.path} path={route.path} element={route.element} />
        ))}
        <Route
          path="*"
          element={
            <p>
              没有找到此页面。
              <Link to="/" className="underline">
                返回运行总览
              </Link>
            </p>
          }
        />
      </Route>
    </Routes>
  );
}
