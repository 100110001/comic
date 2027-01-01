export interface Endpoint {
  method: string;
  url: string;
  label: string;
  group: string;
  hint?: string;
  body?: unknown;
}
export const ENDPOINTS: Endpoint[] = [
  { method: "GET", url: "/api/admin/dashboard", label: "后台看板快照", group: "system" },
  { method: "GET", url: "/api/health", label: "健康检查", group: "system" },
  { method: "GET", url: "/api/ready", label: "数据库就绪检查", group: "system" },
  {
    method: "GET",
    url: "/api/comics?pageOffset=1&pageSize=20",
    label: "漫画列表",
    group: "library",
    hint: "pageOffset 从 1 开始，pageSize 最多 100。",
  },
  {
    method: "GET",
    url: "/api/comics?keyword=关键词&pageOffset=1&pageSize=20",
    label: "搜索漫画与作者",
    group: "library",
    hint: "将 keyword 改为漫画名或作者名。",
  },
  {
    method: "GET",
    url: "/api/comics?random=1&seed=123&pageOffset=1&pageSize=20",
    label: "固定种子随机列表",
    group: "library",
    hint: "同一种子保持随机顺序，可分页并使用缓存；不传种子则每次重新随机。",
  },
  { method: "GET", url: "/api/comics/random", label: "随机漫画", group: "library" },
  { method: "GET", url: "/api/comics/1", label: "漫画详情", group: "library" },
  { method: "GET", url: "/api/chapters/1/images", label: "章节图片", group: "library" },
  { method: "GET", url: "/api/mine/recent", label: "最近阅读", group: "mine" },
  { method: "GET", url: "/api/mine/favorites", label: "收藏漫画", group: "mine" },
  { method: "GET", url: "/api/favorite-authors", label: "收藏作者", group: "mine" },
  {
    method: "PUT",
    url: "/api/comics/1/progress",
    label: "更新阅读进度",
    group: "mine",
    body: { chapterId: 1, pageNumber: 0 },
    hint: "会覆盖阅读位置。章节必须属于该漫画，pageNumber 从 0 开始。",
  },
  {
    method: "POST",
    url: "/api/comics/1/favorite",
    label: "收藏漫画",
    group: "mine",
    hint: "会收藏地址中 ID 对应的漫画。",
  },
  {
    method: "DELETE",
    url: "/api/comics/1/favorite",
    label: "取消收藏漫画",
    group: "mine",
    hint: "会取消收藏，不删除漫画文件。",
  },
  {
    method: "POST",
    url: "/api/favorite-authors",
    label: "收藏作者",
    group: "mine",
    body: { author: "替换为作者名" },
    hint: "会收藏请求体中的作者。",
  },
  {
    method: "DELETE",
    url: "/api/favorite-authors",
    label: "取消收藏作者",
    group: "mine",
    body: { author: "替换为作者名" },
    hint: "会取消收藏请求体中的作者。",
  },
  {
    method: "POST",
    url: "/api/comics/1/open-directory",
    label: "打开漫画文件夹",
    group: "maintenance",
    hint: "会在后端所在电脑打开文件夹，请先替换漫画 ID。",
  },
];

export const endpointGroups = {
  all: "全部接口",
  system: "系统与观测",
  library: "书库浏览",
  mine: "收藏与阅读",
  maintenance: "目录操作",
};
