const { test, after, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const base=fs.mkdtempSync(path.join(os.tmpdir(),"comic-selected-"));
const root=path.join(base,"books"),source=path.join(base,"downloads");
const file=path.join(base,"test.db");
fs.mkdirSync(root);
fs.mkdirSync(source);
mock.method(process,"loadEnvFile",()=>{});
Object.assign(process.env,{
  COMIC_DB_PATH:file, COMIC_ROOT:root, COMIC_IMPORT_ROOTS:JSON.stringify([source]),
  COMIC_DB_READ_ONLY:"0", COMIC_MAINTENANCE_LOCK_DIR:base,COMIC_LOG_DIR:path.join(base,"logs"),
  COMIC_LIBRARY_ID:"lab",MAINTENANCE_TOKEN:"i".repeat(40),
});
delete process.env.COMIC_LEGACY_ROOT;
const {initializeStorage,closeStorage}=require("../dist/db/storage");
initializeStorage(file);
const db=new DatabaseSync(file);
const {previewImport,importSelected}=require("../dist/services/selected-import");
const {digest}=require("../dist/services/import-source");
const {maintenanceInput}=require("../dist/utils/maintenance-input");
const {startMaintenance,getMaintenanceJob}=require("../dist/services/maintenance");
after(()=>{
  db.close();closeStorage();
  fs.rmSync(base,{recursive:true,force:true,maxRetries:3});
});
const location={mode:"batch",trail:[digest(source)],offset:0};
function create(dir,content="fixture"){
  const p=path.join(source,dir);
  fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,content);
  return p;
}
const book=(name)=>previewImport({...location,mode:"book",trail:[...location.trail,digest(path.join(source,name))]});
const request=(p,items=p.items)=>({operation:"import-selected",mode:p.mode,trail:p.trail,offset:p.offset,selected:items.map(({id,stamp})=>({id,stamp}))});
const run=(p,items)=>importSelected(request(p,items),()=>{});
test("来源仅开放配置目录，拒绝路径、嵌套、链接及重放",async(t)=>{
 const browse={mode:"browse",trail:[],offset:0};
 const before=process.env.COMIC_IMPORT_ROOTS;
 try{
   delete process.env.COMIC_IMPORT_ROOTS;
   assert.equal((await previewImport(browse)).total,0);
   process.env.COMIC_IMPORT_ROOTS=JSON.stringify([base]);
   await assert.rejects(previewImport({...browse,trail:[digest(base)]}),/重叠/);
 }finally{process.env.COMIC_IMPORT_ROOTS=before}
 const data=await previewImport(browse);
 assert.equal(data.folders[0].name,"downloads");
 assert.ok(!JSON.stringify(data).includes(base));
 assert.equal(maintenanceInput.safeParse({operation:"preview-import",...browse,path:source}).success,false);
 await assert.rejects(previewImport({...location,trail:[digest("elsewhere")]}));
 const link=path.join(source,"outside");
 fs.symlinkSync(root,link,process.platform==="win32"?"junction":"dir");
 try{await assert.rejects(previewImport({...location,trail:[digest(source),digest(link)]}))}finally{fs.unlinkSync(link)}
 const original=create("变化/1.jpg");
 const p=await book("变化");
 fs.writeFileSync(original,"changed");
 await assert.rejects(run(p),/失效/);
 assert.ok(!fs.existsSync(path.join(root,"变化")));
 process.env.COMIC_DB_READ_ONLY="1";
 try{await assert.rejects(run(p),/只读/)}finally{process.env.COMIC_DB_READ_ONLY="0"}
});
test("只导入所选漫画，新章节重排保留 ID、进度、收藏与其他漫画的可见状态",async()=>{
 db.prepare("INSERT INTO comics(title,source_root) VALUES(?,?)").run("未选中的旧书","library:lab");
 const name="[作者]漫 画 + 特典";
 const original=create(name+"/original/02/0001.jpg","two");
 create("其他/1.jpg");
 const p=await previewImport(location);
 const chosen=p.items.find(i=>i.name===name);
 assert.equal(chosen.author,"作者");assert.equal(chosen.status,"new");
 const progress=[];
 const result=await importSelected(request(p,[chosen]),(stage,d)=>progress.push([stage,d.bytes]));
 assert.equal(result.items[0].ok,true);
 assert.ok(progress.some(([s,b])=>s==="verify"&&b===3));
 assert.equal(fs.readFileSync(original,"utf8"),"two");
 assert.ok(!fs.existsSync(path.join(root,"其他")));
 const select=()=>db.prepare("SELECT c.id AS book,ch.id AS chapter,i.id AS image,c.cover_path,ch.sort_order FROM comics c JOIN chapters ch ON c.id=ch.comic_id JOIN images i ON i.chapter_id=ch.id WHERE ch.title='02'").get();
 const old=select();
 db.prepare("INSERT INTO favorites(comic_id) VALUES(?)").run(old.book);
 db.prepare("INSERT INTO reading_progress(comic_id,chapter_id,image_id) VALUES(?,?,?)").run(old.book,old.chapter,old.image);
 assert.equal((await book(name)).items[0].status,"same");
 await assert.rejects(run(p,[chosen]));
 create(name+"/original/01/0001.jpg","one");
 const update=await book(name);
 assert.equal(update.items[0].status,"append");
 assert.equal(update.items[0].added,1);
 assert.equal((await run(update)).items[0].ok,true);
 assert.deepEqual({...select()},{...old,sort_order:1,cover_path:"library:lab/"+name+"/original/01/0001.jpg"});
 assert.equal(db.prepare("SELECT image_id FROM reading_progress JOIN favorites USING(comic_id)").get().image_id,old.image);
 assert.equal(db.prepare("SELECT deleted_at FROM comics WHERE title='未选中的旧书'").get().deleted_at,null);
 db.prepare("UPDATE comics SET deleted_at='yesterday' WHERE id=?").run(old.book);
 const restore=await book(name);
 assert.equal(restore.items[0].status,"restore");
 assert.equal((await run(restore)).items[0].ok,true);
 assert.equal((await book(name)).items[0].status,"same");
 fs.writeFileSync(original,"xxx");
 const conflict=await book(name);
 assert.equal(conflict.items[0].status,"blocked");
 await assert.rejects(run(conflict));
 assert.equal(fs.readFileSync(path.join(root,name,"original/02/0001.jpg"),"utf8"),"two");
});
test("旧布局只在副本中整理，复制校验失败不发布，入库中断后可以补录",async(t)=>{
 const name="散图测试";
 create(name+"/1.jpg");
 create(name+"/第二话/2.png");
 const p=await book(name);
 assert.ok(p.items[0].normalize);
 const copy=t.mock.method(fs,"copyFileSync",(_from,to)=>fs.writeFileSync(to,"bad"));
 try{assert.equal((await run(p)).items[0].ok,false)}finally{copy.mock.restore()}
 assert.ok(!fs.existsSync(path.join(root,name)));
 assert.ok(!fs.readdirSync(root).some(n=>n.startsWith(".import-")));
 db.exec("CREATE TRIGGER stop_book BEFORE INSERT ON comics BEGIN SELECT RAISE(ABORT,'test'); END");
 try{assert.equal((await run(p)).items[0].ok,false)}finally{db.exec("DROP TRIGGER stop_book")}
 assert.ok(fs.existsSync(path.join(root,name,"original/默认/1.jpg")));
 assert.ok(!fs.existsSync(path.join(source,name,"original")));
 const retry=await book(name);
 assert.equal(retry.items[0].status,"index");
 assert.equal(retry.items[0].copyBytes,0);
 assert.equal((await run(retry)).items[0].ok,true);
 assert.equal((await book(name)).items[0].status,"same");
 create("不完整/1.jpg","");
 create("临时/1.jpg");create("临时/2.jpg.part");
 for(const n of ["不完整","临时"])assert.equal((await book(n)).items[0].status,"blocked");
});
test("真实维护子进程绑定预览、校验选择、拒绝重复并完成缓存收尾",async()=>{
 create("任务/01/1.jpg");
 async function wait(job){
   for(let i=0;i<300;i++){
     const state=getMaintenanceJob(job.id);
     if(!["running","finalizing"].includes(state.status))return state;
     await new Promise(resolve=>setTimeout(resolve,50));
   }
   throw Error("维护任务未完成");
 }
 const preview=await wait(startMaintenance({operation:"preview-import",...location}));
 assert.equal(preview.status,"succeeded");
 const id=preview.result.items.find(i=>i.name==="任务").id;
 const input={operation:"import-selected",confirmed:true,previewId:preview.id,selected:[id]};
 assert.throws(()=>startMaintenance({...input,selected:[id,id]}));
 assert.throws(()=>startMaintenance({...input,selected:[digest("other")]}));
 const job=await wait(startMaintenance(input));
 assert.equal(job.status,"succeeded");
 assert.equal(job.mainCache,"invalidated");
 assert.equal(job.progress.current,1);
 assert.equal(job.result.items[0].ok,true);
});
