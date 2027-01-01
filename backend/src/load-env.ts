// 由各入口共享，ES 模块只执行一次。已有的进程环境变量优先。
try {
  process.loadEnvFile();
} catch (error) {
  // 允许完全由进程环境提供配置，其他读取错误不能静默回退到默认库。
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
    throw error;
}
