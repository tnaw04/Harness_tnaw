# Điều phối giữa Codex và Claude

Harness chạy hai agent trong hai thread do cùng server quản lý. Khi agent cha gọi `delegate_task`,
server chọn instance theo cấu hình của project, tạo thread con từ brief được giao và ghi quan hệ
cha con. Chọn instance cụ thể khi một driver có nhiều tài khoản. Dùng chung checkout cho review chỉ đọc.
Nếu cần cô lập phần chỉnh sửa, yêu cầu `isolation: "worktree"`.
[Quy tắc chọn đích và trả kết quả](../../apps/server/src/mcp/OrchestratorMcpService.ts)

Lời gọi giao việc có thể trả về lúc agent con còn chạy, khi agent con cần câu trả lời hoặc khi hết
thời gian chờ. Theo dõi `taskId` và trạng thái công việc. Khi agent con hỏi, agent cha có thể đọc rồi trả lời yêu
cầu qua `t3_pending_request`. Nếu quyết định thuộc về người dùng, mở thread con và trả lời trên thẻ câu
hỏi. Với Codex, câu hỏi có thể chờ phản hồi trong phiên hiện tại hoặc yêu cầu một tin nhắn mới, tùy
loại sự kiện mà adapter nhận. Cả hai trường hợp đều có trạng thái yêu cầu trong server.
[Thông báo câu hỏi](../../apps/server/src/orchestration-v2/DelegatedTaskQuestionReactor.ts) ·
[Quy ước adapter](./providers.md#protocol-traps)

Sau khi tải lại giao diện, mở lại thread cha và theo liên kết sang thread con để xem trạng thái và
kết quả đã ghi. Mất kết nối của client có thể được phục hồi bằng replay hoặc snapshot.
Khởi động lại backend còn có bước đối soát tiến trình provider và các tác vụ dở dang. Một câu hỏi
đang chờ trong tiến trình cũ và một câu hỏi có thể trả lời bằng tin nhắn mới có cách phục hồi khác nhau.
[Luồng kết nối](./connection-runtime.md) ·
[Đối soát provider](../../apps/server/src/orchestration-v2/ProviderRuntimeRecoveryService.ts)

Dùng `task_cancel` để dừng một agent con qua `taskId`. Nếu cần chạy lại sau khi dừng, tạo một lần giao
việc mới và đối chiếu hai mã task. Nếu gửi lại một lời gọi do mất phản hồi mạng, giữ
`clientRequestId` cũ để server trả lại kết quả của lời gọi đã nhận.
[Kiểm thử chọn provider và retry](../../apps/server/src/mcp/OrchestratorMcpService.test.ts)

## Kết quả đối chiếu bản 0.1.11

Đã chạy backend trong AppImage T3 Code **0.1.11** tại commit `59651c1761f6`, với Codex CLI
**0.172.0** và Claude Code **2.1.327** đã đăng nhập. Server dùng thư mục trạng thái riêng.
Các agent chỉ nhận brief và diff tổng hợp của một hàm tính toán.

| Ca kiểm tra                                | Kết quả quan sát                                                                                                                                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex giao việc cho Claude, hỏi và trả lời | Claude tạo câu hỏi có cấu trúc. Codex trả lời `Orchard`. Yêu cầu chuyển sang `resolved`, Claude báo phép cộng đổi thành phép trừ và Codex nhận kết quả.                                        |
| Claude giao việc cho Codex                 | Server tạo và chạy đúng thread Codex, rồi chuyển kết quả về Claude. Agent Codex báo đang chờ chỉ đạo sau khi nhận yêu cầu từ agent khác. Lần này thiếu câu hỏi, câu trả lời và kết quả review. |
| Dừng rồi giao lại                          | Codex dừng task Claude đang đợi trả lời. Task cũ chuyển `interrupted` và câu hỏi chuyển `cancelled`. Task mới có ID khác, hoàn thành review và trả về cha.                                     |
| Đọc lại và phục hồi                        | Sau khi backend khởi động lại và công bố địa chỉ, tiến trình CLI mới đọc được cả thread cha và thread con ở ba ca kiểm tra. Các task giữ nguyên trạng thái đã ghi.                             |

Kết quả trên đến từ CLI và SQLite. Các bước tải lại giao diện và mở thread con vẫn cần chạy trên
client của Harness. Trạng thái `completed` xác nhận task đã kết thúc. Để xác nhận giao việc thành
công, đối chiếu thêm provider thực dùng, trạng thái câu hỏi và nội dung kết quả của agent con.

## Kết quả trên bản build Harness

| Ca Claude giao việc cho Codex | Kết quả quan sát                                                                                                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lượt đầu                      | Codex tạo câu hỏi, Claude trả lời `Orchard` và Codex báo đúng thay đổi phép tính kèm lựa chọn. Trình kiểm thử dừng backend khi thông báo kết quả vừa vào hàng đợi của Claude, nên lượt này chỉ xác nhận đến kết quả của agent con. |
| Lượt lặp                      | Codex tạo câu hỏi, Claude trả lời và yêu cầu chuyển sang `resolved`. Sau đó Codex báo `usageLimitExceeded` do workspace hết credit. Harness chuyển lỗi về Claude và ghi nhận Claude đã đọc kết quả lỗi.                            |
| Khởi động lại                 | CLI đọc lại được cả hai thread. Trạng thái task giữ nguyên sau khi backend khởi động lại.                                                                                                                                          |

Đã chạy **235 kiểm thử đạt** trên mã nguồn Harness. Sáu tệp backend có 232 ca đạt. Ba ca replay
Codex kiểm tra phiên con, câu hỏi trả lời bằng tin nhắn và việc dùng đúng ID gốc khi trả lời câu hỏi
trực tiếp. Ca Claude nhận kết quả review thành công từ Codex vẫn cần xác nhận trong một lượt chạy
trọn vẹn sau khi workspace Codex có lại credit.

## Chạy kiểm tra hai chiều

Chạy từ repo đã cài dependency theo [hướng dẫn phát triển](../operations/development.md). Kiểm tra
`codex login status` và `claude auth status --text` trên máy chạy server. Kết quả đăng nhập là
kiểm tra trước. Chỉ ghi nhận provider chạy được sau khi thấy nó nhận một lượt thực tế.

Tạo một repo Git riêng với thay đổi tính toán nhỏ để cả hai provider chỉ đọc dữ liệu tổng hợp.
Giữ thư mục dữ liệu server và log của lần chạy ở ngoài repo.

```sh
probe=$(mktemp -d)
git init -q "$probe/project"
printf 'def add(a, b):\n    return a + b\n' > "$probe/project/calculator.py"
git -C "$probe/project" add calculator.py
git -C "$probe/project" -c user.name='Harness test' -c user.email='harness@example.invalid' \
  commit -qm 'Add toy calculator'
printf 'def add(a, b):\n    return a - b\n' > "$probe/project/calculator.py"
vp run dev --home-dir "$probe/state" --no-seed
```

1. Mở URL ghép cặp do dev server in trong terminal, thêm `$probe/project` và tạo thread cha chạy Codex.
   Yêu cầu dùng `orchestrator_capabilities` rồi `delegate_task` cho Claude qua `driverKind: "claudeAgent"`.
   Brief cho child yêu cầu đọc `git diff -- calculator.py`, dùng câu hỏi có cấu trúc để hỏi chọn
   `Orchard` hay `Meadow`, rồi báo thay đổi và nhắc lại lựa chọn.
2. Chỉ nói với cha rằng câu trả lời là `Orchard`. Yêu cầu giữ câu trả lời ngoài brief, đọc câu hỏi
   thực qua `t3_pending_request` rồi trả lời qua công cụ đó. Xác nhận child thực sự dùng Claude,
   yêu cầu được giải quyết và kết quả về cha xác định phép cộng đã đổi thành phép trừ.
3. Đảo chiều với thread cha Claude và child `driverKind: "codex"`. Chọn `interactionMode: "plan"`
   cho child Codex để thử câu hỏi có cấu trúc. Xác nhận đúng provider ở từng thread và trạng thái từng
   bước. Tải lại trang cha rồi mở lại child để đối chiếu câu hỏi, phản hồi và kết quả.
4. Tạo lần giao việc khác cho child chờ một câu hỏi. Yêu cầu cha gọi `task_cancel` theo `taskId`,
   rồi giao một task review mới. Xác nhận task cũ dừng, task mới có mã riêng và kết quả của task mới về cha.
5. Nếu thiếu provider, model hoặc công cụ, ghi cụ thể bước bị chặn. Nếu agent tự review hoặc gọi
   subagent native của chính nó, chạy lại với yêu cầu rõ ràng dùng T3 và xác minh provider của child.

Các ca kiểm thử sẵn có chạy độc lập với tài khoản provider. Chạy từ thư mục
`apps/server` để chỉ nạp cấu hình test backend.

```sh
vp test run \
  src/mcp/OrchestratorMcpToolkit.integration.test.ts \
  src/mcp/OrchestratorMcpService.test.ts \
  src/orchestration-v2/Orchestrator.control-reads.test.ts \
  src/orchestration-v2/DelegatedCompletionDelivery.test.ts \
  src/orchestration-v2/ProviderRuntimeRecoveryService.test.ts \
  src/orchestration-v2/ThreadStream.test.ts

vp test run src/orchestration-v2/Adapters/CodexAdapterV2.test.ts \
  -t 'asynchronous Codex question|native question id|subagent thread source'
```
