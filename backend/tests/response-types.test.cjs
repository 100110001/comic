const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { API } = require("typescript/sync");
const { verifyResponseTypes } = require("../dist/scripts/verify-response-types");

test("响应契约允许可选输入、递归和 null，拦截嵌套的缺失值", (t) => {
  const api = new API();
  const file = path.join(__dirname, "fixtures/response-types.ts");
  const program = api.createProgram([file], { strict: true, types: [], skipLibCheck: true });
  t.after(() => {
    program.dispose();
    api.close();
  });
  assert.equal(program.getSemanticDiagnostics().length, 0);
  const checker = program.getProject().checker;
  const source = program.getSourceFile(file);
  const symbols = checker.getExportsOfModule(checker.getSymbolAtLocation(source));
  function verify(name) {
    const symbol = symbols.find((item) => item.name === name);
    assert.ok(symbol, name);
    verifyResponseTypes(checker, checker.getDeclaredTypeOfSymbol(symbol), source);
  }
  verify("Valid");
  assert.throws(() => verify("Optional"), /get\.response\.items\[\]\.name 不能省略/);
  assert.throws(() => verify("Tuple"), /get\.response\[\] 不能使用 undefined\/void/);
  assert.throws(() => verify("Dictionary"), /get\.response\[key\] 不能使用 undefined\/void/);
  assert.throws(() => verify("Union"), /get\.response\.value 不能使用 undefined\/void/);
});
