# Cấu trúc Harness_tnaw

Harness_tnaw kế thừa toàn bộ cây nguồn và lịch sử của T3 Code đến commit `59651c1761f6c63e9b6056839067066968e6a406` (0.1.11). Bản đầu tập trung vào phiên Codex và Claude do ứng dụng quản lý trên Linux. Mở repo từ thư mục chứa [workspace pnpm](../../pnpm-workspace.yaml).

## Cây thư mục

Cây dưới đây liệt kê các điểm vào cho người phát triển. Dùng `git ls-tree --name-only HEAD` để xem toàn bộ thư mục gốc, kể cả cấu hình ẩn; dùng `git ls-tree -d --name-only HEAD:packages` để liệt kê từng package.

```text
apps/
  desktop/       Electron, cửa sổ, menu native, khởi động server cục bộ
  web/           Giao diện React dùng trong trình duyệt và cửa sổ desktop
  server/        CLI, HTTP/WebSocket, phiên provider, Git, terminal và SQLite
  mobile/        Client React Native
  marketing/     Website giới thiệu dự án upstream
packages/
  contracts/                   Kiểu dữ liệu và schema RPC dùng chung
  client-runtime/              Kết nối, đồng bộ và trạng thái dùng chung phía client
  provider-core/               Giao diện và khả năng chung của provider
  effect-codex-app-server/     Giao thức với tiến trình Codex app-server
  provider-*/                  Driver, đăng ký provider và công cụ kiểm thử
  shared/                      Tiện ích dùng chung giữa các workspace
  source-control-*/            Tích hợp các dịch vụ quản lý mã nguồn
docs/
  internals/          Kiến trúc, ranh giới giữa các thành phần
  orchestration-v2/   Thiết kế điều phối phiên và tác vụ
  operations/         Chạy, kiểm tra và đóng gói
  user/               Hướng dẫn sử dụng
evals/                Kịch bản đánh giá hành vi của agent
scripts/              Công cụ phát triển, kiểm tra và tạo bản phân phối
native/               Thành phần native cho desktop và hệ điều hành
assets/               Tài nguyên giao diện và đóng gói
infra/                Relay và bộ nhớ đệm tác vụ
packaging/            Công thức phân phối, gồm AUR cho Arch Linux
patches/              Bản vá dependency được pnpm áp dụng
.github/              Workflow CI, phát hành và cấu hình GitHub
third-party-licenses/ Thông báo giấy phép của dependency
```

[AGENTS.md](../../AGENTS.md) ghi quy trình làm việc và commit. [package.json](../../package.json) chọn Node, pnpm và định nghĩa các lệnh cấp repo. [pnpm-lock.yaml](../../pnpm-lock.yaml) khóa dependency. [tsconfig.base.json](../../tsconfig.base.json) và [tsconfig.effect.json](../../tsconfig.effect.json) được dùng bởi các workspace TypeScript. [LICENSE](../../LICENSE) ghi điều kiện sử dụng mã upstream.

## Đường đi của một yêu cầu giao việc

```mermaid
sequenceDiagram
    participant A as Agent cha
    participant M as MCP trên server
    participant O as Bộ điều phối và SQLite
    participant P as Adapter của agent con
    participant U as Giao diện
    A->>M: delegate_task với mục tiêu và provider
    M->>O: Ghi tác vụ và liên kết phiên cha, con
    O->>P: Worker mở phiên và giao việc
    P-->>O: Tiến độ, yêu cầu trả lời hoặc kết quả
    O-->>U: Phát cập nhật cho phiên đang theo dõi
    O-->>A: Thông báo phiên cha theo chính sách của tác vụ
```

Server trên máy sở hữu workspace thực thi lệnh Git và khởi động provider. Client nhận tiến độ qua [RPC](../../packages/contracts/src/rpc.ts). Server ghi ý định, trạng thái đã tính, biên nhận của lệnh và công việc chờ xử lý trong cùng transaction. Worker thực hiện tác vụ sau khi commit. Cách tổ chức này cho phép UI tải lại giữa lúc agent đang làm việc. Xem [kiến trúc và các điều kiện khôi phục](./overview.md).

## Muốn sửa gì thì bắt đầu ở đâu?

| Thay đổi | Điểm vào | Cách kiểm tra |
| --- | --- | --- |
| Mở cửa sổ hoặc đổi menu desktop | [Khởi động Electron](../../apps/desktop/src/boot.ts), [thông điệp native](../../apps/desktop/src/i18n/messages.ts) | Mở desktop trên Linux và kiểm tra menu trong từng ngôn ngữ. |
| Sửa giao diện web hoặc bản dịch | [Web client](../../apps/web/src), [catalog web](../../apps/web/src/i18n/translations), [catalog desktop](../../apps/desktop/src/i18n/translations) | Chạy kiểm tra catalog theo [hướng dẫn i18n](./i18n.md), rồi đổi ngôn ngữ và mở lại ứng dụng. |
| Sửa cách kết nối lại hoặc nhận dữ liệu | [Kết nối client](../../packages/client-runtime/src/connection), [WebSocket server](../../apps/server/src/ws.ts) | Tải lại giữa một turn và đối chiếu lịch sử với trạng thái trước khi tải. |
| Đổi công cụ mà agent thấy hoặc cách chọn agent con | [Định nghĩa công cụ](../../apps/server/src/mcp/toolkits/orchestrator/tools.ts), [dịch vụ điều phối MCP](../../apps/server/src/mcp/OrchestratorMcpService.ts) | Chạy [test dịch vụ](../../apps/server/src/mcp/OrchestratorMcpService.test.ts) và thử giao việc theo cả hai chiều. |
| Điều tra yêu cầu hỏi lại hoặc kết quả đến trễ | [Đánh thức phiên cha khi có câu hỏi](../../apps/server/src/orchestration-v2/DelegatedTaskQuestionReactor.ts), [ghi trạng thái](../../apps/server/src/orchestration-v2/EventSink.ts), [worker](../../apps/server/src/orchestration-v2/EffectWorker.ts) | Lần theo ID tác vụ, phiên con và sequence sau khi reload. |
| Sửa hành vi riêng của Codex hoặc Claude | [Codex adapter](../../apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.ts), [Claude adapter](../../apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts) | Chạy test cạnh adapter tương ứng và lặp lại với provider thật trên repo thử. |
| Chạy backend từ CLI | [Điểm vào CLI](../../apps/server/src/bin.ts), [hướng dẫn phát triển](../operations/development.md) | Dùng data directory riêng, kiểm tra HTTP descriptor rồi mở project và thread thử. |

## Đối chiếu với bản gốc

Chạy `git merge-base --is-ancestor 59651c1761f6 HEAD` để kiểm tra lịch sử upstream và `git diff --name-status 59651c1761f6 HEAD` để xem những file fork đã thay đổi. Nhánh `main` của Harness_tnaw có thêm lịch sử khởi tạo và quy tắc riêng trước lần hợp nhất.
