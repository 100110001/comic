import { Link, Route, Routes } from "react-router-dom";
import { WorkbenchLayout } from "@/components/layout";
import { routes } from "@/routes";

export default function App() {
  return (
    <Routes>
      <Route element={<WorkbenchLayout />}>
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
