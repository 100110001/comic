# Docker 本地开发

源码在本机编辑。容器内运行 Node.js、pnpm、Vite、MySQL 和 Redis。Windows 和 Chrome 调试使用本机 Flutter SDK。原生开发与发版命令保持不变。

## 第一次运行

在 Windows 上启动 Docker Desktop，等待 Linux 引擎就绪。在仓库根目录使用 PowerShell 7.2 或更高版本。需要 Flutter 时准备相应目标的本机工具链，先在 `app/` 运行 `flutter doctor` 检查环境。

```powershell
./dev.ps1                         # 输入编号或名称，空格分隔
./dev.ps1 backend web             # 启动后端、管理端及数据库依赖
./dev.ps1 backend windows         # 等后端就绪再打开 Windows 调试窗口
./dev.ps1 windows flutter-web     # 只启动两个阅读器，不要求 Docker
./dev.ps1 all                     # 全部启动
./dev.ps1 status
./dev.ps1 stop
```

每条启动命令都可单独执行。未选择的已运行服务保持原状。首次运行下载镜像和依赖可能较慢。Node 项目按锁文件安装到各自的 Docker 卷，本机不必安装 Node 或 pnpm。没有界面时可用 `docker compose logs -f backend web` 查看启动进度。

| 目标 | 默认行为 |
| --- | --- |
| `db` | 仅 MySQL 8.4 和 Redis 7.4，不占宿主 3306、6379 |
| `backend` | 带起数据库和 Redis，检查 http://127.0.0.1:8888/api/ready |
| `web` | 只启动 http://127.0.0.1:5173 ，访问业务页面需要后端 |
| `windows` | 在独立终端启动 Windows 桌面调试版 |
| `flutter-web` | 在独立终端启动 Chrome，固定 http://localhost:7357 |

Flutter 终端中按 `r` 热重载、`R` 热重启、`q` 退出。与 backend 一起选择时，新启动的客户端临时连接本次容器端口；单独启动沿用已保存的地址或应用默认值。不会重设已运行客户端。切换目标时可先按 `q` 再联合启动。停止命令向本脚本启动的会话发送退出请求并停止 Compose 项目，保留数据库和依赖卷。

## 端口与外部服务

默认不用复制配置。要覆盖配置，在仓库根目录将 `.env.example` 复制为 `.env`，只填写需要的选项。不要覆盖已有文件。

- 宿主已有后端占用 8888 时，设 `DEV_API_PORT=18888`。管理端容器仍访问 `http://backend:8888`。Flutter 联合启动自动读取宿主映射端口。
- 只运行管理端并连接已有后端时，设 `ADMIN_PROXY_TARGET=http://host.docker.internal:8888` 或可从容器访问的服务器地址。改回容器后端时删除此项，重新执行 `./dev.ps1 web`。
- 管理端固定 5173，Flutter Web 固定 7357。端口冲突时检查占用程序，不自动改端口或结束其他进程。
- 仅需容器时可直接用 `docker compose up -d --wait backend web`。按需停止单项用 `docker compose stop web` 等。只改业务源码会自动重载。调整依赖清单与锁文件后，执行 `docker compose restart backend web` 重新安装；改环境配置用 `docker compose up -d` 加对应服务名。更改 Node 工具版本后加 `--build`。

## 开发数据

默认使用新建的独立开发数据库 `comic_dev` 和空目录 `docker/sample-library/`。首次创建数据库卷时加载表结构，不复制本机库，不执行扫描、导入或整理。已有卷如需更新表结构，在确认开发库且没有其他维护任务后执行 `docker compose exec backend npm run db:init`。

要试读，用 `DEV_COMIC_SOURCE=E:/TestBooks` 指向单独的书库副本。目录必须存在，容器内只读，固定书库标识为 `dev`。不要在同一开发库中交替使用不同书库。按[书库维护说明](后台维护使用说明.md)先预览再确认同步，配置 `DEV_MAINTENANCE_TOKEN` 为 32 至 256 字符的独立随机凭据后才可在管理端提交维护。容器无法替宿主打开文件管理器。

开发库和缓存仅供本机开发使用。自定义 `DEV_DB_PASSWORD` 应在首次创建数据库卷前设置，改环境变量不会重置已有密码。切勿将开发凭据用于业务库。不要运行带 `-v` 的 down 命令清理需要保留的数据。

## 排查

- Docker Desktop 开着但引擎未运行时，检查 `docker desktop status` 和 `docker version` 的服务端输出。WSL 虚拟化故障参考 [Microsoft 排查说明](https://learn.microsoft.com/windows/wsl/troubleshooting)。
- 管理端提示无法验证后端版本时，检查目标地址与 `/api/health`。后端单独启动后刷新页面。
- 既有原生命令仍从对应工程目录执行，详见[命令速查](commands.md)。
