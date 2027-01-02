export const titles =
  "海边的来信 绯色浪人 月面旅行 花与雨 夜行 猫的杂货店 去往风之谷 零号机 云上航线 深海灯 夏日之约 银狼 疾走 星之庭 昨日之海 雪国 水族馆 魔法邮差 午后咖啡 磁界 远雷 侦探手记 牵牛花 绿岛".split(
    " ",
  );
// 示例书库同时展示多部作品和短书架，书名与封面仍按原索引对应。
export const authors = [
  "白石紬",
  "九条灯",
  "小鸟游莲",
  "白石紬",
  "九条灯",
  "佐野猫",
  "森野伊吹",
  "鹿见悠",
  "白石紬",
  "白石紬",
  "白石紬",
  "九条灯",
  "九条灯",
  "森野伊吹",
  "白石紬",
  "川端泉",
  "白石紬",
  "森野伊吹",
  "佐伯裕二",
  "九条莲",
  "九条灯",
  "黑泽龙一",
  "白石紬",
  "白石紬",
];
// 每张原型封面对应一组系列作品。目录、筛选和阅读器共享同一份示例数据。
export const illustrations = titles.length;
export const volumes = ["春之卷", "远方篇", "特别篇", "冬日手记", "终章"];
export const artists = [
  "浅野遥",
  "藤川葵",
  "林北辰",
  "夏目澪",
  "高桥青",
  "久野千秋",
  "陆小满",
  "树下晴",
];
for (const [volume, name] of volumes.entries()) {
  for (let i = 0; i < illustrations; i++) {
    titles.push(`${titles[i]} · ${name}`);
    authors.push(
      volume < 2 || i % 4 === 0 ? authors[i] : artists[(i + volume * 3) % artists.length],
    );
  }
}
titles[27] = "《花与雨 · 春之卷》";
titles[32] = "云上航线 · 在北纬三十五度遇见从未抵达的夏天和那座藏在雨幕深处的灯塔";
authors[38] = "";
export const chapterNames = [
  "站台上的信",
  "沿海列车",
  "灯塔尽头",
  "不期而遇",
  "月光下的约定",
  "逆风",
  "末班电车",
  "雨停之前",
  "无名之岛",
  "群星之间",
  "回声",
  "远行",
];
export const chapters = (id: number) => (id === 0 ? 3 : id % 5 === 0 ? 1 : 2 + ((id * 13) % 35));
export const pagesPer = (id: number) => (id === 0 ? 2 : 8 + ((id * 7) % 23));
export const totalPages = (id: number) => chapters(id) * pagesPer(id);
export const chapter = (id: number, p: number) => Math.floor(p / pagesPer(id));
export const chapterTitle = (id: number, c: number) => {
  if (chapters(id) === 1) return displayName(id);
  const name = chapterNames[(id + c) % chapterNames.length];
  return id === 0 ? name : `第 ${c + 1} 话 ${name}`;
};
const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};
// 与 display_title.dart 同步，只解码一层，不解析标签。
export function displayTitle(raw: string) {
  return raw.replace(
    /&(amp|lt|gt|quot|apos|nbsp|#\d{1,10}|#[xX][\da-fA-F]{1,8});/g,
    (match, key: string) => {
      if (entities[key]) return entities[key];
      const code = Number(key.slice(1).replace(/^[xX]/, "0x"));
      return code < 32 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)
        ? match
        : String.fromCodePoint(code);
    },
  );
}
export const displayName = (id: number) => displayTitle(titles[id]);
export function cardTitle(id: number) {
  const title = displayName(id);
  return /^《([^《》]+)》$/.exec(title)?.[1].trim() || title;
}
export const age = (id: number) => (id * 11 + 4) % 120;
export const newChapters = new Set([3, 17, 40, 52, 84, 104]);
export const authorId = (id: number) => authors.indexOf(authors[id]);
// 示例标题按原字符串排序，同名以漫画编号决胜，和服务端的默认顺序一致。
export function compareTitles(a: number, b: number) {
  return titles[a] === titles[b] ? a - b : titles[a] < titles[b] ? -1 : 1;
}
export const booksByAuthor = (id: number) =>
  order.filter((book) => authors[book] === authors[id]).sort(compareTitles);
export const order = titles.map((_, i) => i);
