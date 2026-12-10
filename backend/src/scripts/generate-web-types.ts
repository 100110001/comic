import { format } from "prettier";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { verifyApiRoutes } from "./verify-api-routes";
import { verifyResponseTypes } from "./verify-response-types";

async function main() {
  // 只解析类型，不加载业务模块；生成过程不启动服务或连接数据库。
  const root = path.resolve(__dirname, "../..");
  const entry = path.join(root, "src/contracts/index.ts");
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
    const endpoints = (name: string) => {
      const exported = checker
        .getExportsOfModule(symbol)
        .find((item) => item.name === name)!;
      const target =
        exported.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(exported)
          : exported;
      const type = checker.getDeclaredTypeOfSymbol(target);
      if (name === "ApiEndpoints") verifyResponseTypes(checker, type, source);
      return checker.getPropertiesOfType(type).map((item) => item.name);
    };
    const fileEndpoints = new Set(endpoints("FileEndpoints"));
    verifyApiRoutes(
      root,
      new Set([...endpoints("ApiEndpoints"), ...fileEndpoints]),
      fileEndpoints,
    );
    const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
    const declarations = checker.getExportsOfModule(symbol).map((exported) => {
      const target =
        exported.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(exported)
          : exported;
      const declaration = target.declarations?.[0];
      if (
        declaration &&
        (ts.isInterfaceDeclaration(declaration) ||
          (ts.isTypeAliasDeclaration(declaration) &&
            (declaration.typeParameters ||
              /[\\/]contracts[\\/](catalog|monitor|maintenance)\.ts$/.test(
                declaration.getSourceFile().fileName,
              ))))
      ) {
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
    const rawOutput =
      "// 此文件由 backend 的 npm run types:web 自动生成，请勿手动修改。\n\n" +
      declarations.join("\n\n") +
      "\n";
    const output = await format(rawOutput, { parser: "typescript" });
    const destination = path.resolve(root, "../web/types.ts");
    const generatedSource = ts.createSourceFile(
      destination,
      output,
      ts.ScriptTarget.Latest,
      true,
    );
    const checkPublicType = (node: ts.Node) => {
      if (
        node.kind === ts.SyntaxKind.AnyKeyword ||
        node.kind === ts.SyntaxKind.UnknownKeyword ||
        ts.isImportTypeNode(node)
      )
        throw new Error("公开契约不能包含any、unknown或后端import类型");
      ts.forEachChild(node, checkPublicType);
    };
    checkPublicType(generatedSource);
    const apiSource = program.getSourceFile(
      path.join(root, "src/contracts/api.ts"),
    )!;
    const rows: string[] = [];
    const display = (node?: ts.TypeNode) =>
      node
        ? node.getText(apiSource).replace(/\s+/g, " ").replaceAll("|", "\\|")
        : "never";
    for (const declaration of apiSource.statements) {
      if (
        !ts.isInterfaceDeclaration(declaration) ||
        declaration.name.text !== "ApiEndpoints"
      )
        continue;
      for (const member of declaration.members) {
        if (
          !ts.isPropertySignature(member) ||
          !member.type ||
          !member.name ||
          !ts.isStringLiteral(member.name)
        )
          continue;
        const type = ts.isIntersectionTypeNode(member.type)
          ? member.type.types[0]!
          : member.type;
        if (!ts.isTypeReferenceNode(type))
          throw new Error("接口清单必须使用JsonEndpoint");
        const args = type.typeArguments;
        rows.push(
          `| \`${member.name.text}\` | ${display(args?.[1])} | ${display(args?.[2])} | ${display(args?.[3])} | ${display(args?.[0])} | ${display(args?.[4])} |`,
        );
      }
    }
    const inventory =
      "# API 接口清单\n\n此文件由 backend 的 `npm run types:web` 生成，请勿手改。参数约束、错误、兼容规则见[API字段与响应标准](API字段与响应标准.md)。类型定义见[web/types.ts](../web/types.ts)。`never`表示没有业务参数或附加字段，不代表历史接口会拒绝所有额外输入。\n\n" +
      "| 方法与路径 | 路径参数 | 查询参数 | 请求体 | 成功 data | 成功顶层附加字段 |\n| --- | --- | --- | --- | --- | --- |\n" +
      rows.join("\n") +
      "\n\n维护三个接口还需要 `MaintenanceHeaders`。创建任务成功为202，其余JSON成功为200。\n\n## 文件接口\n\n" +
      [...fileEndpoints]
        .map(
          (key) =>
            `- \`${key}\`：路径参数JobKeyParams，查询参数g为缓存代际、v兼容旧调用，均可选且不作业务校验；成功为WebP文件，失败未发头时为JSON，已发头后可断流；支持HEAD、206和304。`,
        )
        .join("\n") +
      "\n";
    const inventoryPath = path.resolve(root, "../docs/API接口清单.md");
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
      if (
        !fs.existsSync(inventoryPath) ||
        fs.readFileSync(inventoryPath, "utf8").replaceAll("\r\n", "\n") !==
          inventory
      ) {
        console.error("API接口清单已过期，请运行 npm run types:web");
        process.exitCode = 1;
      }
    } else {
      fs.writeFileSync(destination, output);
      fs.writeFileSync(inventoryPath, inventory);
      console.log("已生成 web/types.ts（全部API契约）");
    }
  }
}
void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "类型生成失败");
  process.exitCode = 1;
});
