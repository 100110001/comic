import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// 静态核对真实挂载路径，不导入Express或启动后端。
export function verifyApiRoutes(
  root: string,
  declared: Set<string>,
  files: Set<string>,
) {
  const found = new Set<string>();
  const sourceAt = (file: string) =>
    ts.createSourceFile(
      file,
      fs.readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
  const walk = (file: string, prefix: string) => {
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
          file: path.resolve(
            path.dirname(file),
            `${node.moduleSpecifier.text}.ts`,
          ),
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
      if (method === "route" || method === "all")
        throw new Error(`未支持的路由注册形式：${file} ${method}`);
      if (!first || !ts.isStringLiteral(first)) {
        if (method === "use" && first && ts.isIdentifier(first)) {
          const target = imports.get(first.text);
          if (target?.file.includes(`${path.sep}routes${path.sep}`))
            walk(target.file, prefix);
          continue;
        }
        throw new Error(
          `路由必须使用可静态核对的字符串路径：${file} ${method}`,
        );
      }
      const route = `${prefix}${first.text === "/" ? "" : first.text}`;
      if (method === "use") {
        const child = call.arguments[1];
        const target =
          child && ts.isIdentifier(child) ? imports.get(child.text) : undefined;
        if (target) walk(target.file, route);
        continue;
      }
      if (
        !["get", "post", "put", "patch", "delete", "head", "options"].includes(
          method,
        )
      )
        continue;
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
            node.expression.text === "apiOk"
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
          ts.forEachChild(node, inspect);
        };
        inspect(controller);
      }
      if (!files.has(key) && !responseKey)
        throw new Error(`JSON路由未使用公开响应契约：${key}`);
    }
  };
  const app = sourceAt(path.join(root, "src/app.ts"));
  const mounts: string[] = [];
  for (const statement of app.statements) {
    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isCallExpression(statement.expression)
    )
      continue;
    const call = statement.expression;
    if (
      !ts.isPropertyAccessExpression(call.expression) ||
      call.expression.name.text !== "use"
    )
      continue;
    if (
      !call.arguments.some(
        (argument) => ts.isIdentifier(argument) && argument.text === "router",
      )
    )
      continue;
    const prefix = call.arguments[0];
    if (!prefix || !ts.isStringLiteral(prefix))
      throw new Error("API根挂载必须为字符串路径");
    mounts.push(prefix.text);
  }
  if (mounts.length !== 1) throw new Error("必须有且仅有一个公开API根挂载");
  walk(
    path.join(root, "src/routes/root.ts"),
    mounts[0] === "/" ? "" : mounts[0]!,
  );
  const differences = [...found]
    .filter((key) => !declared.has(key))
    .concat([...declared].filter((key) => !found.has(key)));
  if (differences.length)
    throw new Error(`API路由与契约不一致：${differences.join("、")}`);
}
