# Kiến trúc và cấu trúc thư mục

## Ranh giới tích hợp

Electron mở cửa sổ và khởi động backend. Màn hình Lò Rèn nằm trong renderer React đang dùng cho desktop. Route bắt đầu của desktop chọn phòng tương ứng dự án, còn liên kết trực tiếp vào phiên giữ nguyên đích. Logic bố cục chạy trên các projection và cơ chế kết nối đã có. React render các nút, danh sách, nhãn và tương tác bàn phím. Canvas 2D render tile nền và hiệu ứng phòng. Sprite có thể được gắn vào nút DOM để giữ focus, biểu tượng và tên truy cập được.

Ứng dụng lấy dữ liệu từ server quản lý workspace. Server tiếp tục sở hữu việc khởi động CLI, thực thi trong môi trường dự án, kiểm tra quyền, theo dõi phiên và ghi kết quả. UI dùng catalog provider, đường dẫn phiên và luồng phê duyệt hiện có. Tác vụ do người dùng giao từ phòng dùng đường launch được xác thực dành cho client. Tác vụ do agent giao tiếp tục đi qua MCP nội bộ của phiên. Hai đường cung cấp quan hệ phiên có thể đọc chung cho Lò Rèn.

Nguồn hiện tại: [Electron](../../apps/desktop/src/window/DesktopWindow.ts), [route chat](../../apps/web/src/routes/_chat.tsx), [khung phiên](../../apps/web/src/components/ThreadRouteView.tsx), [quản lý instance](../../apps/server/src/provider/ProviderInstanceRegistry.ts), [điều phối MCP](../../apps/server/src/mcp/OrchestratorMcpService.ts) và [hợp đồng điều phối](../../packages/contracts/src/orchestratorMcp.ts).

## Dữ liệu đề xuất

`environmentId` là một phần của khóa phạm vi trên client. Server xác thực quyền đối với `projectId` trong môi trường đích. Dữ liệu cấu hình đội, task, mẫu luồng và lượt chạy lưu trong SQLite của server đó. Chế độ xem Phòng/Danh sách, giảm chuyển động và bật âm thanh là tùy chọn cục bộ của người xem.

| Dữ liệu            | Trường chính                                                                                                   | Quy tắc                                                                                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ForgeMember`      | `id`, `projectId`, `name`, `roleLabel`, `instructions`, `spriteId`, `modelSelection`, `revision`, `archivedAt` | `modelSelection` dùng kiểu có sẵn. Thành viên dùng ID riêng dù trùng provider, model hoặc vai trò                                                 |
| `ForgeAssignment`  | `id`, `projectId`, `memberId`, `threadId`, `requestId`, `retryOf`, `memberSnapshot`, `createdAt`               | Ràng buộc duy nhất theo dự án và `requestId`. Snapshot giữ danh tính hiển thị, chỉ dẫn và đích model đã xác nhận. Trạng thái phiên đọc từ backend |
| `ForgeHandoff`     | `id`, `projectId`, `sourceThreadId`, `targetThreadId`, `taskId`, `sequence`                                    | Projection đọc từ dữ liệu parent/child và context transfer của server. Thành viên hai đầu chỉ được gán qua liên kết đã xác định                   |
| `ForgeWorkflow`    | `id`, `projectId`, `name`, `revision`, `steps`                                                                 | Mỗi bước gồm ID ổn định, tên, người nhận, chỉ dẫn và chính sách chuyển tiếp                                                                       |
| `ForgeWorkflowRun` | `id`, `projectId`, `workflowSnapshot`, `status`, `currentStepId`, `revision`                                   | Ghi bản chụp mẫu và cấu hình người nhận khi chạy. Mỗi attempt lưu ID lượt chạy, ID bước, số thứ tự và tham chiếu assignment                       |

Chuẩn hóa tên bot và vai trò bằng trim. Tên và vai trò dài từ 1 đến 60 ký tự, chỉ dẫn tối đa 4.000 ký tự. Brief nhập từ phòng tối đa 8.000 ký tự. Giới hạn ứng dụng nhỏ hơn trần prompt hiện tại để giao diện, snapshot và preview dễ dùng. Chỉ dẫn và brief là nội dung workspace. Thông tin đăng nhập vẫn nằm trong cấu hình provider, và payload giữa các bước chỉ gồm brief, tóm tắt kết quả và tham chiếu phiên/diff được phép đọc.

## Hợp đồng client/server

Các tên sau dùng cho thiết kế và kế hoạch. Hợp đồng viết trong `packages/contracts/src/agentForge.ts`, nối vào RPC và quyền hiện có. Các thao tác liên quan đến phiên yêu cầu quyền phù hợp, kể cả khi yêu cầu tới từ đường dẫn trực tiếp.

| RPC                                         | Đầu vào chính                                                                                                                            | Kết quả                                                                     |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `forge.readProject`                         | `projectId`                                                                                                                              | Đội và tóm tắt tác vụ, projection bàn giao, cursor để đồng bộ               |
| `forge.watchProject`                        | `projectId`, `afterSequence`                                                                                                             | Sự kiện mới có thứ tự, hoặc yêu cầu lấy snapshot khi cursor không dùng được |
| `forge.upsertMember`                        | `projectId`, dữ liệu bot, `expectedRevision` khi sửa                                                                                     | Bot đã lưu, hoặc lỗi xung đột kèm phiên bản hiện tại                        |
| `forge.archiveMember`                       | `projectId`, `memberId`, `expectedRevision`                                                                                              | Bot được lưu trữ và loại khỏi bộ chọn cho việc mới                          |
| `forge.assign`                              | `projectId`, `memberId`, `expectedMemberRevision`, `requestId`, brief, `retryOf` khi có                                                  | Biên nhận gồm `assignmentId` và `threadId`. Cùng yêu cầu trả cùng biên nhận |
| `forge.saveWorkflow`, `forge.startWorkflow` | Phạm vi và phiên bản cấu hình, `requestId` khi chạy                                                                                      | Mẫu đã lưu hoặc ID lượt chạy của bản chụp đã xác nhận                       |
| `forge.advanceWorkflow`                     | `projectId`, `runId`, `expectedRevision`, hành động duyệt/chạy lại/dừng, `requestId`. Tùy chọn người nhận và revision khi duyệt/chạy lại | Trạng thái mới của lượt chạy và biên nhận thao tác                          |

Đổi model hoặc provider của thành viên chỉ áp dụng cho lần giao mới. Nếu instance đã tắt, model bị gỡ, thành viên bị lưu trữ hoặc khác phiên bản trong lúc gửi, server trả lỗi và hướng UI mở cấu hình. Khi request ID bị dùng cho payload khác, trả lỗi xung đột. Một lần chạy lại có ID yêu cầu mới.

Trên MCP nội bộ, mở rộng `orchestrator_capabilities` để phiên trong dự án tra danh sách thành viên đang hoạt động cùng tên, vai trò, ID và model. Bổ sung `target.forgeMemberId` tùy chọn cho `delegate_task`. Khi có ID này, server chọn instance, model và chỉ dẫn từ thành viên đã xác thực trong dự án của phiên gọi, ghi liên kết bot với thread con và từ chối target xung đột. Các lời gọi hiện tại chọn provider hoặc model tiếp tục qua đường cũ.

## Vòng đời và khôi phục

```mermaid
flowchart LR
    A[Ứng dụng Electron] --> B[React Lò Rèn và UI phiên]
    B -->|RPC có xác thực| C[Backend workspace]
    C --> D[SQLite và projection]
    C --> E[Orchestration và provider registry]
    E --> F[Codex / Claude / AGY]
    F --> E
    D -->|snapshot và sự kiện| B
```

- Ghi biên nhận, liên kết assignment→thread và yêu cầu launch theo giao dịch hoặc durable outbox có cùng khóa idempotency. Worker chạy qua cơ chế hiện có. Khởi động lại ở giữa các bước lấy lại cùng assignment và thread.
- UI đọc snapshot làm mốc, đăng ký sự kiện sau cursor và áp dụng theo thứ tự. Khi phát hiện gap, lấy snapshot mới. Chỉ chạy hoạt ảnh bàn giao cho sự kiện mới đã xác nhận, nhớ ID đã hiển thị trong vòng đời màn hình. Bàn giao trong snapshot hoặc replay đồng bộ chỉ cập nhật lịch sử.
- Nếu một bot có nhiều phiên, nhãn tổng ưu tiên yêu cầu phê duyệt hoặc trả lời, sau đó đang chạy và đang khởi động. Danh sách giữ từng phiên và số việc đang mở. Lỗi đã kết thúc xuất hiện trong lịch sử và trên tác vụ được chọn.
- Luồng tuần tự dùng trạng thái kết thúc và đầu ra cuối đã ghi trong phiên để xác nhận bước thành công. Chính sách `manual` lưu trạng thái chờ duyệt, `automatic` tạo yêu cầu launch bước kế tiếp với khóa dựa trên `runId`, `stepId` và số attempt. Khi đích cấu hình không còn khả dụng, ghi bước bị chặn. Một thao tác duyệt hoặc chạy lại có thể chọn đích thay thế sau khi xác thực. Lưu đích này với attempt mới và giữ nguyên mẫu cùng các attempt trước. Kết quả tới sau khi dừng vẫn đọc được và lượt đã dừng giữ trạng thái cuối.
- Quyền mở task, thẻ hỏi, diff và terminal được kiểm tra qua cơ chế của phiên. Bước workflow không thay thế duyệt quyền chạy lệnh. Server giữ đúng chế độ quyền của môi trường và repo.

## Cấu trúc repo đề xuất

Tên tệp mới dưới đây là phần của kế hoạch. Giữ quy ước hiện có của ứng dụng React, Electron, contracts và server.

```text
apps/
  desktop/src/window/DesktopWindow.ts       # điểm vào desktop nếu cần truyền chế độ khởi động
  web/src/
    routes/_chat.forge.tsx                  # màn hình phòng thuộc shell hiện có
    components/forge/
      ForgePage.tsx                         # phòng, danh sách, khung phiên
      ForgeScene.tsx                        # tile nền và bố cục sprite
      ForgeTeamDialog.tsx                   # tạo và sửa đội
      ForgeAssignDialog.tsx                 # brief và preview người nhận
      ForgeWorkflowPanel.tsx                # mẫu luồng và lượt chạy
      forgeSceneState.ts                    # ánh xạ dữ liệu phiên thành trạng thái nhìn thấy
      assets/                               # tile, sprite và biểu tượng dùng trong app
    i18n/translations/                      # chuỗi giao diện theo locale
  server/src/
    orchestration-v2/forge/
      ForgeTeamService.ts                   # cấu hình đội và validate
      ForgeAssignmentService.ts             # khởi chạy và biên nhận
      ForgeProjectProjection.ts            # phòng và bàn giao theo dự án
      ForgeWorkflowService.ts               # chuyển bước, duyệt và khôi phục
    persistence/Migrations/                # bảng, khóa duy nhất và index
packages/
  contracts/src/agentForge.ts               # dữ liệu, sự kiện, input/output RPC
  client-runtime/src/forge/                 # snapshot, stream, vòng đời cache
docs/ui/                                    # bản thảo giao diện, kế hoạch và nghiệm thu
```

Xem thêm [cấu trúc repo đang chạy](../internals/cau-truc-repo.md), [kết nối và đồng bộ](../internals/connection-runtime.md) và [thiết lập Antigravity CLI](../user/linux-harness.md#kết-nối-codex-claude-và-antigravity-cli).
