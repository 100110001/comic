const test=require("node:test"),assert=require("node:assert/strict");
const {allocateReport,writeReport,readReport,expireReport}=require("../dist/services/maintenance/report");
const {reportQuery}=require("../dist/contracts/report");
test("完整报告按书、类型和路径分页，过期后不可访问",async t=>{
 const id=crypto.randomUUID(),file=allocateReport(id);
 t.after(()=>expireReport(id));
 await writeReport(file,async add=>{
 for(let i=0;i<501;i++)add({kind:i%2?"索引":"缺页",book:"书"+(i%3),file:"书"+(i%3)+"/"+("长".repeat(300))+i+".jpg",advice:"核对"});
 });
 const result=readReport(id,{page:"21"});
 assert.equal(result.total,501);assert.equal(result.books,3);assert.equal(result.rows.length,1);
 assert.equal(readReport(id,{book:"书1",kind:"索引"}).matches,84);
 assert.equal(readReport(id,{q:"500.JPG"}).matches,1);
 assert.equal(reportQuery.safeParse({path:"../"}).success,false);
 expireReport(id);assert.equal(readReport(id,{}),undefined);
});
