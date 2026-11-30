# Kế hoạch triển khai Lò Rèn

> Bản thảo thực thi. Bắt đầu các tác vụ triển khai sau khi chủ repo duyệt thiết kế. Dùng `executing-plans` khi làm trực tiếp hoặc `subagent-driven-development` khi chủ repo chọn triển khai qua subagent.

**Mục tiêu** · Phát hành màn hình desktop đồ họa pixel để người dùng cấu hình đội agent, giao việc và theo dõi các phiên thật.

**Kiến trúc** · Renderer dùng React và Canvas 2D trong Electron. Backend dùng SQLite, RPC và orchestration hiện tại để lưu cấu hình, khởi động đúng CLI và đồng bộ theo dự án. Việc chuyển bước workflow do server ghi nhận và phục hồi.

**Nền tảng** · TypeScript, React, Canvas 2D, Effect, SQLite, Electron, Vite+ và pnpm của repo.

**Thiết kế** · [Phạm vi](./01-san-pham.md), [luồng thao tác](./02-man-hinh-va-luong.md), [đồ họa](./03-do-hoa-pixel.md) và [hợp đồng và cấu trúc thư mục](./04-kien-truc.md).

## Ràng buộc chung

- Bản đầu nghiệm thu trên Linux desktop. Dùng provider thật Codex, Claude và Antigravity qua `agy` trong các ca phát hành.
- Thành viên, lịch sử, mẫu luồng và lượt chạy tách theo dự án. Chọn instance và model từ môi trường đích. Bot cùng CLI phân biệt qua ID riêng.
- Tiếng Việt mặc định, English có thể chuyển trong app. Theo pipeline i18n của repo cho các locale có sẵn. Nội dung nhập của người dùng giữ nguyên.
- Dùng route phiên, cơ chế khởi chạy, quyền, phê duyệt, kết quả và diff hiện có. Kiểm tra server-side với mọi RPC có đọc hoặc thay đổi dữ liệu dự án.
- Ghi commit riêng bằng tiếng Việt khi mỗi tác vụ hoàn tất và đã kiểm tra. Dùng danh tính Git của Nam Nguyen, push theo [quy tắc repo](../../AGENTS.md).

## Ca cần kiểm tra sớm

| Ca dễ lỗi                                                               | Tác vụ sở hữu |
| ----------------------------------------------------------------------- | ------------- |
| Mở link phiên khi Lò Rèn là trang đầu, hoặc chưa có dự án               | 1.2           |
| Hai cửa sổ sửa cùng bot hoặc model bị gỡ sau khi mở form                | 2.1 và 2.2    |
| Gửi lại khi mất phản hồi, hoặc server khởi động lại lúc launch          | 3.1           |
| Hai bot dùng cùng CLI, reconnect nhận lại sự kiện bàn giao              | 3.3           |
| Duyệt đồng thời, kết quả đến muộn sau khi dừng hoặc crash giữa hai bước | 4.2 và 4.3    |

## Đợt 1 · Phòng pixel trên desktop

### 1.1 · Dựng cảnh và danh sách cùng một trạng thái

**Tệp dự kiến** · `apps/web/src/components/forge/ForgeScene.tsx`, `ForgePage.tsx`, `forgeSceneState.ts`, `assets/` và `ForgeScene.browser.test.tsx` trong cùng thư mục.

**Giao diện** · `ForgeScene` nhận danh sách bot, bot đang chọn, chế độ chuyển động và callback chọn bot. Dữ liệu thử là fixture trong test và môi trường phát triển.

- [ ] Viết kiểm thử render ba sprite riêng, chọn bot bằng bàn phím, danh sách cho cùng kết quả chọn và chế độ giảm chuyển động dùng khung tĩnh.
- [ ] Tách tile, lớp vật dụng, sprite bot và biểu tượng theo [đặc tả đồ họa](./03-do-hoa-pixel.md). Dùng canvas cho nền và hiệu ứng. Phủ nút bot bằng DOM.
- [ ] Dựng bố cục rộng, bố cục chi tiết dạng ngăn ở cửa sổ hẹp, trạng thái trống và danh sách khi phòng đông.
- [ ] Từ `apps/web`, chạy `vp test run --project browser src/components/forge/ForgeScene.browser.test.tsx`. Kiểm tra zoom 125%, focus, chữ có dấu và hình pixel trên desktop.

### 1.2 · Nối với shell Electron và phiên

**Tệp dự kiến** · `apps/web/src/routes/_chat.forge.tsx`, `_chat.index.tsx`, `apps/web/src/components/forge/ForgePage.browser.test.tsx`, chuỗi i18n của web. Đọc cơ chế mở cửa sổ trong `apps/desktop/src/window/DesktopWindow.ts` trước khi quyết định có cần truyền thêm tham số.

- [ ] Viết ca mở desktop không có link, mở link phiên cụ thể, dự án đầu tiên chưa có đội và đổi dự án trong phòng.
- [ ] Chọn Lò Rèn ở đường vào desktop đủ điều kiện. Giữ route của liên kết phiên, chỉ dẫn onboarding và nút **Phiên** hoạt động qua router hiện có.
- [ ] Nối hành động trong trạng thái trống tới luồng thêm dự án. Bổ sung nút cài đặt, điều hướng bằng phím và dữ liệu ngôn ngữ.
- [ ] Chạy test browser của trang phòng và test hiện có cho cửa sổ trong `apps/desktop`. Mở app bằng hướng dẫn Linux và kiểm tra đúng màn hình khi khởi động và khi mở deep link.

**Điểm nghiệm thu** · Mở Harness desktop vào phòng đúng dự án, chuyển tới chat và quay lại phòng. Dữ liệu phiên chưa có bot vẫn truy cập được qua **Phiên**.

## Đợt 2 · Cấu hình đội do người dùng chọn

### 2.1 · Lưu đội và kiểm tra tính hợp lệ

**Tệp dự kiến** · `packages/contracts/src/agentForge.ts`, `packages/contracts/src/rpc.ts`, `apps/server/src/orchestration-v2/forge/ForgeTeamService.ts`, `ForgeTeamService.test.ts`, migration mới trong `apps/server/src/persistence/Migrations/` và đăng ký trong `Migrations.ts`. Nối RPC ở server theo pattern endpoint bảo vệ theo dự án.

**Giao diện** · `forge.readProject`, `forge.upsertMember`, `forge.archiveMember` như [hợp đồng](./04-kien-truc.md#hợp-đồng-clientserver).

- [ ] Viết ca migrate database đã có dự án, tạo hai bot cùng instance, lưu bot ở hai dự án, người dùng thiếu quyền, sửa trùng revision và model hết khả dụng.
- [ ] Tạo bảng và khóa dự án, thêm validation tên/role, model selection và kiểm tra catalog. Tăng revision khi sửa. Giữ bản ghi đã lưu trữ để truy xuất lịch sử.
- [ ] Từ `apps/server`, chạy `vp test run src/orchestration-v2/forge/ForgeTeamService.test.ts`. Xác nhận restart backend đọc lại cùng thành viên và không tự tạo cấu hình đội.

### 2.2 · Thiết lập đội trong phòng

**Tệp dự kiến** · `apps/web/src/components/forge/ForgeTeamDialog.tsx`, `ForgeTeamDialog.browser.test.tsx`, `ForgePage.tsx`, module query trong `packages/client-runtime/src/forge/` và chuỗi i18n.

- [ ] Viết ca thêm hai bot chung CLI, đổi role và sprite, lưu qua xung đột, lưu trữ bot và sửa kết nối AGY.
- [ ] Dùng bộ chọn instance và model theo dự án. Nối form tạo/sửa/lưu trữ vào RPC. Với xung đột, giữ dữ liệu người dùng vừa nhập và cho tải bản mới.
- [ ] Dùng kết quả server để cập nhật đội. Cản ghi khi mất kết nối, giữ cảnh và tên bot gần nhất. Dẫn lỗi provider về cài đặt tương ứng.
- [ ] Chạy `vp test run --project browser src/components/forge/ForgeTeamDialog.browser.test.tsx` từ `apps/web` và `vp run i18n:check` từ gốc. Tải lại desktop để kiểm tra đội và đổi ngôn ngữ.

**Điểm nghiệm thu** · Người dùng tạo Codex review, Codex triển khai, Claude và AGY theo cấu hình tùy ý. Hai dự án có thể phân vai khác nhau và không lẫn đội.

## Đợt 3 · Giao việc trực tiếp và thấy bàn giao thật

### 3.1 · Khởi chạy phiên đúng bot và ghi biên nhận

**Tệp dự kiến** · Hợp đồng `agentForge.ts`, `ForgeAssignmentService.ts`, `ForgeAssignmentService.test.ts`, migration assignment và nút tích hợp command/worker khởi chạy hiện có trong `apps/server/src/orchestration-v2/`.

**Giao diện** · `forge.assign` nhận dự án, người nhận, revision, request ID và brief. Trả `assignmentId` và `threadId`.

- [ ] Viết ca cùng request trả cùng ID, cùng ID với nội dung khác bị từ chối, thành viên bị sửa sau preview, provider tắt, dự án khác quyền, crash giữa ghi nhận và launch.
- [ ] Cấp thread ID ổn định trước khi launch và ghi assignment, snapshot, liên kết phiên và yêu cầu launch theo ràng buộc giao dịch trong thiết kế. Dùng cùng khóa idempotency cho dispatch và phục hồi.
- [ ] Nối ngữ cảnh vai trò và brief vào lần chạy đầu, giữ model và quyền đã xác thực. Khi retry có chủ đích, tạo ID khác và lưu `retryOf`.
- [ ] Chạy `vp test run src/orchestration-v2/forge/ForgeAssignmentService.test.ts` từ `apps/server` và test launch/khôi phục liền kề.

### 3.2 · Giao việc và đọc kết quả từ Lò Rèn

**Tệp dự kiến** · `apps/web/src/components/forge/ForgeAssignDialog.tsx`, `ForgeAssignDialog.browser.test.tsx`, `ForgePage.tsx`, `ForgePage.browser.test.tsx` và chuỗi i18n.

- [ ] Viết ca chọn bot, xem preview đúng model, gửi lại qua timeout, mở đúng phiên, dừng và chạy lại.
- [ ] Nối nút **Giao việc** tới form và biên nhận. Giữ request ID đến khi server xác nhận hoặc người dùng chủ động đổi yêu cầu. Dùng phản hồi backend để hiện trạng thái chờ/lỗi.
- [ ] Mở đúng phiên và thẻ phê duyệt/hỏi đáp theo khả năng route hiện có. Mở diff và kết quả qua UI phiên. Dùng chính sách dừng của phiên.
- [ ] Từ `apps/web`, chạy `vp test run --project browser src/components/forge/ForgeAssignDialog.browser.test.tsx src/components/forge/ForgePage.browser.test.tsx`. Kiểm tra bằng phiên thử có câu hỏi và phiên đã hoàn tất.

### 3.3 · Đồng bộ phòng và bàn giao giữa phiên

**Tệp dự kiến** · `ForgeProjectProjection.ts`, `ForgeProjectProjection.test.ts` trong `apps/server/src/orchestration-v2/forge/`, `packages/contracts/src/orchestratorMcp.ts`, `apps/server/src/mcp/OrchestratorMcpService.ts` và test của service, module đồng bộ trong `packages/client-runtime/src/forge/`, `forgeSceneState.ts` và `ForgeScene.tsx`.

**Giao diện** · `forge.readProject` trả snapshot, `forge.watchProject` trả sự kiện theo cursor. Dùng ID phiên để ánh xạ tới thành viên.

- [ ] Viết ca hai bot cùng provider, giao qua `target.forgeMemberId`, thành viên ngoài dự án hoặc đã lưu trữ, handoff chưa ánh xạ, task cha chờ task con, kết quả đến muộn, event lặp, mất cursor và chuyển dự án khi stream đang mở.
- [ ] Cho phiên tra đội trong `orchestrator_capabilities`. Mở rộng `delegate_task` để nhận ID thành viên tùy chọn và gắn danh tính chính xác vào phiên con. Giữ tương thích với lời gọi cũ chọn theo provider/model.
- [ ] Chiếu trạng thái và quan hệ cha/con từ orchestration. Áp dụng trạng thái theo thứ tự. Khi đổi dự án, hủy subscription cũ và loại phản hồi tới muộn của scope cũ.
- [ ] Nối lịch sử bàn giao và hiệu ứng cuộn thư. Snapshot và replay cập nhật lịch sử. Chỉ hiệu ứng hóa sự kiện trực tiếp mới xác nhận.
- [ ] Chạy test projection ở server, test cảnh ở web và test T3 hiện có cho điều phối, câu hỏi, kết quả, stream và recovery. Kiểm tra end-to-end Codex → Claude và một hướng có AGY trong repo thử.

**Điểm nghiệm thu** · Lò Rèn nhận và phản ánh việc thật của ba CLI. Người dùng giao đúng bot, trả lời hoặc duyệt, xem kết quả, theo dõi bàn giao và tải lại mà không sinh tác vụ trùng.

**Đã chạy trên AppImage Linux** · Claude → Claude và Codex → Claude đã bàn giao theo ID bot và mở đúng phiên con từ Lò Rèn. Chiều Claude → Codex tạo đúng phiên con và agent cha xác nhận đã nhận kết quả. Ca có AGY cần một instance Antigravity đã đăng nhập và tải được model trong Harness.

## Đợt 4 · Luồng nhiều bước do chủ dự án định nghĩa

### 4.1 · Lưu mẫu và xác nhận cấu hình chạy

**Tệp dự kiến** · `agentForge.ts`, `ForgeWorkflowService.ts`, migration workflow, `apps/web/src/components/forge/ForgeWorkflowPanel.tsx` và test.

**Hợp đồng mẫu** · `forge.saveWorkflow` tạo hoặc sửa mẫu theo `expectedRevision`, `forge.readProject` trả danh sách mẫu, và `forge.previewWorkflow` trả mẫu cùng cấu hình hiện tại của từng bước. Mỗi dự án có danh sách riêng trong SQLite. ID bước giữ nguyên khi đổi thứ tự. Chỉ lượt chạy mới ghi bản chụp đã xác nhận.

- [ ] Viết ca tạo mẫu, đổi thứ tự bước, chọn chính sách duyệt, bot đã lưu trữ và xem trước người nhận theo phiên bản hiện tại.
- [ ] Thêm form bước tuần tự và cấu hình `manual` hoặc `automatic` khi chuyển sang bước kế tiếp. Kiểm tra bot đang khả dụng trước khi chạy. Tạo bản chụp cấu hình xác nhận cùng lượt chạy.
- [ ] Chạy test lưu mẫu, xung đột, thiếu quyền và giữ nguyên snapshot lượt cũ khi mẫu thay đổi.

### 4.2 · Chạy tuần tự, duyệt và xử lý lỗi

**Tệp dự kiến** · `ForgeWorkflowService.ts`, `ForgeWorkflowService.test.ts`, migration bảng lượt chạy/attempt và worker chuyển tiếp trong `apps/server/src/orchestration-v2/forge/`.

**Giao diện** · `forge.startWorkflow` trả lượt chạy. `forge.advanceWorkflow` nhận revision, request ID và hành động. Mỗi attempt dùng `forge.assign` hoặc cùng dịch vụ nội bộ theo khóa ổn định.

- [ ] Viết ca thành công, chờ duyệt, duyệt hai lần, crash lúc chuyển bước, bước lỗi rồi retry với bot cũ hoặc bot thay thế, dừng lúc đang chạy và phản hồi đến sau khi dừng.
- [ ] Khi bước thành công, lưu kết quả và trạng thái chuyển tiếp. Bước chờ duyệt không chạy cho tới khi có quyết định hợp lệ. Bước tự động tạo yêu cầu launch đã khóa idempotency.
- [ ] Giữ cursor bước hiện tại và số attempt. Khi lỗi, tạm dừng luồng với nguyên nhân. Retry chỉ mở lại bước đó. Nếu có người nhận thay thế, xác thực đích và lưu cùng attempt mới. Dừng dùng hành động dừng tác vụ hiện hành và chặn chuyển tiếp.
- [ ] Chạy `vp test run src/orchestration-v2/forge/ForgeWorkflowService.test.ts` từ `apps/server` và thử khởi động lại SQLite trong từng trạng thái chờ.

### 4.3 · Hiển thị lượt chạy và thao tác phục hồi

**Tệp dự kiến** · `ForgeWorkflowPanel.tsx`, `ForgeWorkflowPanel.browser.test.tsx`, `ForgePage.tsx` và chuỗi i18n.

- [ ] Viết test browser cho preview, xác nhận duyệt, kết quả stale giữa hai cửa sổ, đổi bot trước khi gửi và lần chạy lại.
- [ ] Hiện các bước và attempt, liên kết kết quả, nút **Duyệt và tiếp tục**, **Chạy lại bước** và **Dừng luồng** theo trạng thái. Khi người nhận không khả dụng, cho chọn và xác nhận đích thay thế trước khi tiếp tục.
- [ ] Chạy `vp test run --project browser src/components/forge/ForgeWorkflowPanel.browser.test.tsx`. Thử mẫu có Claude → Codex → AGY, sau đó đổi người nhận ở mẫu khác để kiểm tra vai trò độc lập với CLI.

**Điểm nghiệm thu** · Luồng phát đúng thứ tự, giữ bước duyệt và phục hồi sau đóng app hoặc restart backend. Quan sát được đầu ra từng bước và lựa chọn người nhận.

## Đợt 5 · Nghiệm thu và phát hành desktop

### 5.1 · Chạy trọn bộ trên app Linux

- [ ] Dùng repo thử và state directory riêng theo [hướng dẫn Linux](../user/linux-harness.md) và [runbook điều phối](../internals/dieu-phoi-agent.md). Chạy toàn bộ [ma trận nghiệm thu](./06-nghiem-thu.md). Ghi provider, tình huống, kết quả và hạng mục bị chặn nếu tài khoản, CLI hoặc quota chưa sẵn sàng.
- [ ] Đo tải cảnh rộng, cửa sổ hẹp, giảm chuyển động, đổi dự án và quay lại sau khi ẩn app. Chạy `vp run i18n:check`, `vp run check:changed` và các test mục tiêu cho phần thay đổi.
- [ ] Dùng `vp run dist:desktop:linux` để đóng AppImage x64. Mở artifact từ desktop, kiểm tra icon, nhãn, lựa chọn dự án, phiên cũ và hành động chọn CLI. Thử nâng từ dữ liệu của bản trước trên bản sao.

### 5.2 · Bàn giao và đường quay lại giao diện phiên

- [ ] Bổ sung lựa chọn trang khởi động **Lò Rèn** hoặc **Phiên** trong phần giao diện của cài đặt desktop. Lưu lựa chọn bằng cơ chế tùy chọn cục bộ và dùng Lò Rèn làm mặc định.
- [ ] Kiểm tra lựa chọn trang khởi động sau khi mở lại app và kiểm tra nút **Phiên** khi một bot đang chạy. Xác nhận deep link phiên vẫn có ưu tiên.
- [ ] Cập nhật hướng dẫn vận hành dành cho người dùng theo tính năng đã phát hành. Lưu ảnh hoặc video nghiệm thu ngoài mã nguồn nếu chứa dữ liệu máy, log hoặc thông tin phiên thực.
- [ ] Chốt kết quả từng ca của bản phát hành. Chỉ đánh dấu provider đã nghiệm thu sau khi chạy CLI thật. Push các commit đã kiểm tra theo quy tắc repo.

**Điểm nghiệm thu** · AppImage mở được từ desktop Linux, Lò Rèn có đầy đủ cấu hình đội và giao việc, workflow đúng với phạm vi phát hành, giao diện phiên vẫn truy cập được khi cần.
