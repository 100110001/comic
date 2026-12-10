import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// 只解析类型，不加载业务模块；生成过程不启动服务或连接数据库。
const root = path.resolve(__dirname, "../..");
const entry = path.join(root, "src/contracts/maintenance.ts");
const config = ts.readConfigFile(
  path.join(root, "tsconfig.json"),
  ts.sys.readFile,
);
if (config.error) throw new Error("无法读取后端 TypeScript 配置");
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
const program = ts.createProgram([entry], parsed.options);
const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
if (diagnostics.length) {
  console.error(
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCanonicalFileName: (name) => name,
      getCurrentDirectory: () => root,
      getNewLine: () => "\n",
    }),
  );
  process.exitCode = 1;
} else {
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entry)!;
  const symbol = checker.getSymbolAtLocation(source)!;
  const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
  const declarations = checker.getExportsOfModule(symbol).map((exported) => {
    const target =
      exported.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(exported)
        : exported;
    const declaration = target.declarations?.[0];
    if (declaration && ts.isInterfaceDeclaration(declaration)) {
      return printer.printNode(
        ts.EmitHint.Unspecified,
        declaration,
        declaration.getSourceFile(),
      );
    }
    const type = checker.getDeclaredTypeOfSymbol(target);
    const text = checker.typeToString(
      type,
      undefined,
      ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias,
    );
    if (text.includes("import(") || text === "any")
      throw new Error("生成类型包含未展开的后端依赖");
    return `export type ${exported.name} = ${text};`;
  });
  const output =
    "// 此文件由 backend 的 npm run types:web 自动生成，请勿手动修改。\n\n" +
    declarations.join("\n\n") +
    "\n";
  const destination = path.resolve(root, "../web/types.ts");
  // 比较语法树：忽略格式、联合类型前导竖线及末尾分号差异。
  const tokens = (value: string) => {
    const source = ts.createSourceFile(
      "types.ts",
      value,
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node: ts.Node): unknown => {
      const children: unknown[] = [];
      ts.forEachChild(node, (child) => {
        children.push(visit(child));
      });
      return [
        node.kind,
        ts.isIdentifier(node) || ts.isLiteralExpression(node)
          ? node.text
          : null,
        children,
      ];
    };
    return JSON.stringify(visit(source));
  };
  if (process.argv.includes("--check")) {
    if (
      !fs.existsSync(destination) ||
      tokens(fs.readFileSync(destination, "utf8")) !== tokens(output)
    ) {
      console.error(
        "web/types.ts 已过期，请从 backend 执行 npm run types:web，再运行 web 的格式化。",
      );
      process.exitCode = 1;
    }
  } else {
    fs.writeFileSync(destination, output);
    console.log("已生成 web/types.ts（维护接口）");
  }
}
