import type { Node } from "typescript/ast";
import * as ts from "typescript/sync";

/** 只检查输出；请求中的可选参数仍允许省略。 */
export function verifyResponseTypes(
  checker: ts.Checker,
  endpoints: ts.Type,
  location: Node,
): void {
  const visited = new Set<number>();
  function visit(type: ts.Type, field: string): void {
    if (type.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void))
      throw new Error(
        `响应字段 ${field} 不能使用 undefined/void，请明确使用 null`,
      );
    if (visited.has(type.id)) return;
    visited.add(type.id);
    if (type.isUnionType()) {
      for (const branch of type.getTypes()) visit(branch, field);
      return;
    }
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      for (const element of checker.getTypeArguments(type as ts.TypeReference))
        visit(element, `${field}[]`);
      return;
    }
    // 原始值（包括 null）无需遍历其库方法；交叉类型按合并后的字段检查。
    if (!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)))
      return;
    for (const property of checker.getPropertiesOfType(type)) {
      const name = `${field}.${property.name}`;
      if (property.flags & ts.SymbolFlags.Optional)
        throw new Error(
          `响应字段 ${name} 不能省略，请声明必需字段并使用 null 表示无值`,
        );
      visit(checker.getTypeOfSymbolAtLocation(property, location), name);
    }
    for (const index of checker.getIndexInfosOfType(type))
      visit(index.valueType, `${field}[key]`);
  }
  for (const endpoint of checker.getPropertiesOfType(endpoints)) {
    const type = checker.getTypeOfSymbolAtLocation(endpoint, location);
    const response = checker.getPropertyOfType(type, "response");
    if (!response) throw new Error(`接口 ${endpoint.name} 缺少 response 契约`);
    visit(
      checker.getTypeOfSymbolAtLocation(response, location),
      `${endpoint.name}.response`,
    );
  }
}
