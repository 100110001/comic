import path from "node:path";
import * as ts from "typescript/ast";
import type { Program } from "typescript/sync";

// 静态核对真实挂载路径，不导入 Hono 或启动后端。
export function verifyApiRoutes(
  root: string,
  declared: Set<string>,
  program: Program,
) {
  const found = new Set<string>();
  const sourceAt = (file: string) => {
    const source = program.getSourceFile(file);
    if (!source) throw new Error(`路由文件不在编译项目中：${file}`);
    return source;
  };
  const stack = new Set<string>();
  const entry = path.join(root, "src/app.ts");
  let rootMounts = 0;
  const walk = (file: string, prefix: string, router: string) => {
    if (stack.has(file)) throw new Error(`子路由循环挂载：${file}`);
    stack.add(file);
    const source = sourceAt(file);
    const imports = new Map<string, { file: string; name: string }>();
    for (const node of source.statements) {
      if (
        !ts.isImportDeclaration(node) ||
        !ts.isStringLiteral(node.moduleSpecifier)
      )
        continue;
      const bindings = node.importClause?.namedBindings;
      if (!bindings || !ts.isNamedImports(bindings)) continue;
      for (const item of bindings.elements)
        imports.set(item.name.text, {
          file: path.resolve(path.dirname(file), node.moduleSpecifier.text),
          name: item.propertyName?.text ?? item.name.text,
        });
    }
    for (const statement of source.statements) {
      if (
        !ts.isExpressionStatement(statement) ||
        !ts.isCallExpression(statement.expression)
      )
        continue;
      const call = statement.expression;
      if (!ts.isPropertyAccessExpression(call.expression)) continue;
      const method = call.expression.name.text;
      const first = call.arguments[0];
      if (["use", "onError", "notFound"].includes(method)) continue;
      const receiver = call.expression.expression;
      if (
        !ts.isIdentifier(receiver) ||
        receiver.text !== router ||
        ![
          "route",
          "get",
          "post",
          "put",
          "patch",
          "delete",
          "head",
          "options",
        ].includes(method)
      )
        throw new Error(`未支持的路由注册形式：${file} ${method}`);
      if (!first || !ts.isStringLiteral(first)) {
        throw new Error(
          `路由必须使用可静态核对的字符串路径：${file} ${method}`,
        );
      }
      const route = `${prefix}${first.text === "/" ? "" : first.text}`;
      if (method === "route") {
        const child = call.arguments[1];
        const target =
          child && ts.isIdentifier(child) ? imports.get(child.text) : undefined;
        if (!target || call.arguments.length !== 2)
          throw new Error(`子路由挂载必须使用导入的路由对象：${file}`);
        if (file === entry) rootMounts++;
        walk(target.file, route, target.name);
        continue;
      }
      if (file === entry && method === "get" && route === "/static/*") continue;
      const key = `${method.toUpperCase()} ${route || "/"}`;
      if (found.has(key)) throw new Error(`重复路由：${key}`);
      found.add(key);
      let responseKey: string | undefined;
      for (const argument of call.arguments.slice(1)) {
        const target = ts.isIdentifier(argument)
          ? imports.get(argument.text)
          : undefined;
        if (
          !target ||
          !target.file.includes(`${path.sep}controllers${path.sep}`)
        )
          continue;
        const controller = sourceAt(target.file).statements.find(
          (node) =>
            ts.isFunctionDeclaration(node) && node.name?.text === target.name,
        );
        if (!controller) continue;
        const inspect = (node: ts.Node) => {
          if (
            ts.isCallExpression(node) &&
            ts.isIdentifier(node.expression) &&
            node.expression.text ===
              (key === "GET /api/admin/maintenance/backups/:id"
                ? "apiDownload"
                : "apiOk")
          ) {
            const value = node.arguments[0];
            if (value && ts.isStringLiteral(value)) {
              if (value.text !== key)
                throw new Error(
                  `响应契约与挂载路由不匹配：${key} / ${value.text}`,
                );
              responseKey = value.text;
            }
          }
          node.forEachChild(inspect);
        };
        inspect(controller);
      }
      if (!responseKey) throw new Error(`JSON路由未使用公开响应契约：${key}`);
    }
    stack.delete(file);
  };
  walk(entry, "", "app");
  if (rootMounts !== 1) throw new Error("必须有且仅有一个公开 API 根挂载");
  const differences = [...found]
    .filter((key) => !declared.has(key))
    .concat([...declared].filter((key) => !found.has(key)));
  if (differences.length)
    throw new Error(`API路由与契约不一致：${differences.join("、")}`);
}
