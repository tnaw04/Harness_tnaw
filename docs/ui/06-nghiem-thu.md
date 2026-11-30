# Ma trận nghiệm thu

Bảng này là điều kiện kiểm tra khi triển khai. Dùng workspace thử, vòng đời SQLite có restart và nội dung tác vụ tổng hợp.

| Mã      | Kịch bản                                                                                    | Kết quả cần quan sát                                                                                                                                      |
| ------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI-01   | Mở app Linux, với dự án đang dùng hoặc chưa có dự án                                        | Vào Lò Rèn, chọn đúng dự án hoặc mở được luồng thêm. Deep link mở đúng phiên                                                                              |
| UI-02   | Thu hẹp cửa sổ còn 800×600, dùng Tab/Enter/Escape và zoom 125%                              | Mở được bot, tác vụ, yêu cầu duyệt và đóng ngăn chi tiết. Nhãn không bị cắt mất thông tin quan trọng                                                      |
| UI-03   | Đổi Tiếng Việt → English → Tiếng Việt khi có task đang chạy                                 | Chuỗi ứng dụng đổi chính xác. Tên vai trò, brief, log và task ID được giữ                                                                                 |
| UI-04   | Bật giảm chuyển động, đổi sang danh sách, ẩn rồi mở app                                     | Trạng thái vẫn đọc được. Hoạt ảnh dừng khi ẩn và chế độ giảm chuyển động dùng khung tĩnh                                                                  |
| TEAM-01 | Tạo hai Codex cùng model nhưng khác vai trò, thêm Claude và AGY                             | Cả bốn bot có ID riêng. Đổi vai trò và sprite được. Tải lại phòng giữ đúng cấu hình                                                                       |
| TEAM-02 | Đổi sang dự án thứ hai, sửa cùng một bot từ hai cửa sổ                                      | Đội tách theo dự án. Lưu stale nhận lỗi, giữ bản nhập và cho tải bản hiện tại                                                                             |
| TEAM-03 | Tắt provider, gỡ model hoặc lưu trữ người nhận sau khi mở form                              | UI giữ lịch sử và nêu nguyên nhân. Server từ chối lệnh stale, người dùng chọn lại người nhận                                                              |
| TASK-01 | Giao việc trực tiếp lần lượt cho Codex, Claude, AGY thật                                    | Mỗi phiên báo đúng instance và model. Kết quả mở được từ bot tương ứng                                                                                    |
| TASK-02 | Agent hỏi, chờ quyền, bị dừng hoặc lỗi                                                      | Trạng thái và hành động khác nhau, mở đúng phiên/thẻ. Retry có ID mới và liên kết lần cũ                                                                  |
| TASK-03 | Làm mất phản hồi trước khi UI nhận biên nhận, gửi lại                                       | Cùng request ID và payload trả cùng assignment và thread. Payload khác bị từ chối                                                                         |
| TASK-04 | Restart backend giữa lúc lưu assignment và launch                                           | Tác vụ đã nhận phục hồi và có một lần khởi chạy logic, hoặc báo lỗi có thể xử lý                                                                          |
| HAND-01 | Codex giao Claude, Claude giao Codex, một chiều thực tế có AGY                              | Bàn giao ghi đúng phiên cha/con. Cuộn thư tới đúng bot khi có liên kết. Xem được brief và kết quả                                                         |
| HAND-02 | Agent chọn một trong hai bot chung CLI theo ID, giao thêm lượt cũ theo provider rồi tải lại | Lượt chỉ định hiện đúng bot. Lượt chưa liên kết vẫn mở được phiên. Handoff cũ không nháy lại                                                              |
| AUTH-01 | Gọi RPC bằng quyền chỉ đọc hoặc dùng ID phiên/dự án ngoài phạm vi                           | Server từ chối thao tác ghi và dữ liệu ngoài quyền. Bước duyệt trong workflow không tăng quyền chạy lệnh                                                  |
| WF-01   | Ba bước tuần tự, bước đầu cần duyệt, bước hai tự động                                       | Bước hai chờ duyệt, bắt đầu một lần sau duyệt. Bước ba chỉ chạy sau khi bước hai thành công                                                               |
| WF-02   | Bước giữa lỗi, đổi người nhận để retry, chỉnh mẫu khi lượt cũ đang chạy                     | Chỉ bước giữa có attempt mới cho bot thay thế. Mẫu mới có hiệu lực khi bắt đầu lượt mới. Kết quả lượt cũ giữ liên kết đúng                                |
| WF-03   | Tải lại ở bước duyệt, duyệt từ hai cửa sổ, restart lúc chuyển bước                          | Khôi phục đúng bước và quyết định. Bước sau được launch một lần                                                                                           |
| WF-04   | Dừng khi bước đang chạy và kết quả về sau khi dừng                                          | Lượt vẫn dừng, không sinh bước mới. Kết quả muộn còn trong lịch sử                                                                                        |
| PERF-01 | Có 12 bot, nhiều sự kiện trong một phút, chuyển dự án trong khi nhận stream                 | Trên máy nghiệm thu, cảnh đang hiển thị duy trì tối thiểu 30 fps trong 60 giây. Sau đổi dự án không còn sự kiện cũ và không tăng số subscription còn sống |
| REL-01  | Build AppImage Linux, mở từ desktop và dùng bản sao dữ liệu trước khi nâng cấp              | Đúng biểu tượng Harness, dữ liệu phiên cũ mở được, có Lò Rèn và chế độ mở danh sách phiên                                                                 |

## Điều kiện kết thúc từng bản

- **Bản đầu** · UI, TEAM, TASK, HAND, AUTH, PERF và REL đạt. Kiểm tra một lần từ mở app, thiết lập đội đến giao việc và mở kết quả thật.
- **Bản workflow** · Đạt toàn bộ ca của bản đầu và các ca WF. Chạy một chuỗi ba provider rồi chạy lại với người nhận được đổi trong cấu hình.

Ghi phiên bản build, CLI/model, điều kiện thử, ca đạt hoặc bị chặn và nguyên nhân. Tài khoản hết quota không được ghi như ca đạt. Chạy lại ca bị chặn trước khi công bố provider đó đã nghiệm thu.

## Kết quả AppImage Linux x86_64 0.1.11

Kiểm tra trên dự án Git thử và thư mục dữ liệu riêng ngày 01-12-2026.

- **Bàn giao.** Claude → Claude và Codex → Claude mở đúng phiên con và hiện kết quả từ Lò Rèn. Chiều Claude → Codex mở đúng phiên con. Phiên Codex hoàn tất và phiên Claude xác nhận đã nhận câu trả lời.
- **Luồng.** Chạy hai bot Codex (`gpt-6.2-sol`) với bước đầu chờ duyệt. App chọn mẫu vừa lưu, hiển thị đúng người nhận từng bước, giữ bước chờ duyệt sau tải lại và chỉ chạy bước hai sau khi duyệt. Cả hai kết quả hiển thị trong lượt chạy.
- **Khởi động và nâng cấp.** App mở Lò Rèn mặc định, ghi nhớ lựa chọn **Phiên** và mở lại Lò Rèn từ thanh bên. Bản sao SQLite từ bản trước được nâng lược đồ và vẫn mở được câu trả lời trong phiên con đã lưu.
- **Ngôn ngữ.** Chuyển Tiếng Việt → English → Tiếng Việt từ cài đặt và mở lại câu trả lời đã lưu. Cần thêm ca đổi ngôn ngữ khi agent đang chạy.
- **Cảnh và cửa sổ hẹp.** Cảnh 12 bot trên Xvfb ghi nhận khoảng 60 callback `requestAnimationFrame` mỗi giây trong 60 giây khi phòng ở trạng thái nghỉ. Ở 800×600 và zoom 125%, dùng bàn phím để bật giảm chuyển động, mở đủ 12 hàng, mở form giao việc và đóng bằng Escape. Cần đo thêm khi dồn sự kiện và chuyển dự án.
- **AGY.** `agy` 1.5.20 liệt kê được model khi chạy trực tiếp. Hồ sơ Harness thử riêng chưa có model để giao việc. Cần đăng nhập Antigravity trong Harness và chạy lại ca có AGY cùng chuỗi ba provider.
