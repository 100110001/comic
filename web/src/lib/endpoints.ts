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
  {
    method: "GET",
    url: "/api/super-resolution/monitor",
    label: "超分监视状态",
    group: "images",
  },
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
  {
    method: "POST",
    url: "/api/images/resolve",
    label: "解析图片地址",
    group: "images",
    body: {
      upscale: false,
      images: [{ id: 1, version: "替换为原图URL中的v参数", priority: 0 }],
    },
    hint: "先查章节图片，复制图片 ID 与 URL 的 v 参数。最多 11 张，priority 为 0–10；upscale 为 true 时可能启动超分。",
  },
  {
    method: "GET",
    url: "/api/super-resolution/policy",
    label: "超分策略与可用性",
    group: "images",
    hint: "查询当前超分配置与运行可用性，可能探测 GPU。",
  },
  {
    method: "POST",
    url: "/api/super-resolution/jobs",
    label: "提交超分任务",
    group: "images",
    body: { images: [{ id: 1, version: "替换为原图URL中的v参数" }] },
    hint: "最多 11 张；需要真实图片 ID 与版本。可能启动推理并占用 GPU。",
  },
  {
    method: "GET",
    url: "/api/super-resolution/jobs?keys=替换为任务key",
    label: "查询超分任务",
    group: "images",
    hint: "填写提交或解析响应中的 64 位 key；多个 key 用逗号分隔，最多 11 个。",
  },
  {
    method: "GET",
    url: "/api/super-resolution/files/替换为任务key",
    label: "获取超分图片",
    group: "images",
    hint: "填写已完成任务的 key；图片响应展示类型与大小。",
  },
  {
    method: "DELETE",
    url: "/api/super-resolution/cache",
    label: "清空超分缓存",
    group: "images",
    hint: "会停止正在运行的超分任务、清空队列，并删除超分缓存文件。",
  },
];

export const endpointGroups = {
  all: "全部接口",
  system: "系统与观测",
  library: "书库浏览",
  mine: "收藏与阅读",
  images: "图片与超分",
  maintenance: "目录操作",
};
