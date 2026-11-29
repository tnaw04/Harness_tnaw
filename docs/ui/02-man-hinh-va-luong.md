# Màn hình và luồng thao tác

## Màn hình chính

```text
┌─ Harness_tnaw ────── [Dự án ▾] ── [Đội] [Luồng] [Phiên] [⚙] ─────────┐
│                                                                       │
│  Lò Rèn                                    Phiên đang chọn            │
│  ┌───────────── Cảnh pixel ─────────────┐  ┌────────────────────────┐ │
│  │ Codex                    Claude      │  │ Claude · Triển khai     │ │
│  │ [Đang làm] ── cuộn thư ─► [Đã nhận]  │  │ [Chat] [Diff] [Xem phiên]│ │
│  │                                       │  │                          │ │
│  │           Lò than         AGY         │  │ Mục tiêu và tiến độ      │ │
│  │                            [Rảnh]     │  │ [Giao việc] [Dừng]       │ │
│  └───────────────────────────────────────┘  └────────────────────────┘ │
│  [Hoạt động] Cuộn thư từ Codex → Claude             [Danh sách đội]    │
└───────────────────────────────────────────────────────────────────────┘
```

Thanh trên chọn dự án, mở cấu hình đội, phiên và cài đặt. Mục **Luồng** xuất hiện khi phát hành đợt 4. Cảnh hiển thị bot, trạng thái và bàn giao. Khung bên phải cho biết bot đang chọn, việc đang làm và hành động hợp lệ. Chọn một phiên cụ thể nếu bot có nhiều tác vụ đang chạy. Composer, thẻ phê duyệt, diff và terminal hiện có được mở qua khung chi tiết hoặc chế độ phiên đầy đủ theo khả năng của bố cục.

Ở cửa sổ hẹp, phần chi tiết mở thành ngăn riêng và danh sách đội là đường truy cập nhanh. Tab bàn phím đến từng thành viên và nút. Enter mở chi tiết, Escape đóng ngăn hoặc hộp thoại đang mở. Khi quay lại phòng, focus trở về nút đã mở chi tiết. Âm thanh chỉ phát khi đã bật trong cài đặt.

### Trạng thái khi mở phòng

| Tình huống                  | Màn hình và hành động                                                            |
| --------------------------- | -------------------------------------------------------------------------------- |
| Chưa có dự án               | Phòng trống, nút **Mở dự án** dùng luồng thêm dự án hiện có                      |
| Đã chọn dự án, chưa có đội  | Nút **Thiết lập đội** mở bộ chọn CLI và model                                    |
| Đang đồng bộ                | Dùng trạng thái gần nhất nếu có và hiện **Đang đồng bộ**. Cho xem dữ liệu đã tải |
| Mất kết nối                 | Gắn nhãn **Mất kết nối** và tạm khóa thao tác ghi cho đến khi đồng bộ lại        |
| Bot mất provider hoặc model | Giữ bot trong đội với lỗi cấu hình và nút **Sửa kết nối**                        |

## Cấu hình đội

1. Từ **Đội**, chọn **Thêm bot**.
2. Chọn một instance trong môi trường của dự án và model hiện có. Với AGY, lỗi thiếu CLI, đăng nhập hoặc không tải được model dẫn về cài đặt Antigravity.
3. Đặt tên hiển thị, vai trò tự nhập, chỉ dẫn làm việc và mẫu sprite. Kiểu sprite tương ứng CLI là gợi ý thẩm mỹ, mọi thành viên dùng được mọi kiểu.
4. Lưu và thấy bot trong phòng. Form sửa hiện phiên bản hiện tại. Nếu hai cửa sổ cùng lưu, cửa sổ đến sau nhận thông báo thay đổi và giữ bản nhập để đối chiếu.
5. Lưu trữ thành viên để bỏ khỏi bộ chọn cho việc mới. Phiên và lịch sử đã gán vẫn mở được. Nếu bước tiếp theo của một lượt đang chạy trỏ tới bot đó, Lò Rèn tạm dừng và cho anh chọn lại người nhận cho bước đó.

## Giao việc trực tiếp

1. Chọn một bot và bấm **Giao việc**. Khi mở từ nút chung của phòng, chọn người nhận trước khi gửi.
2. Nhập mục tiêu và, nếu cần, điều kiện hoàn thành. Preview thể hiện người nhận, model, chỉ dẫn của vai trò và môi trường checkout.
3. Gửi vào đúng dự án. Server cấp ID tác vụ và phiên. UI mở mục tác vụ, hiển thị trạng thái chờ đến khi provider bắt đầu. Nếu gửi lại do mất phản hồi mạng, giữ ID yêu cầu để truy xuất cùng tác vụ.
4. Khi có câu hỏi hoặc yêu cầu quyền, nút **Trả lời** hoặc **Xem yêu cầu** mở đúng thẻ trong phiên. Khi hoàn tất, **Xem kết quả** mở output và diff từ phiên.
5. **Dừng** theo cơ chế của phiên. **Chạy lại** tạo lần mới có liên kết tới lần trước, dùng cấu hình hiển thị trong preview mới. Anh có thể đổi người nhận trước khi chạy lại.

## Bàn giao giữa bot

Agent có thể tra danh sách đội của dự án và giao việc cho một thành viên cụ thể theo cấu hình của anh. Khi server xác nhận tác vụ con, Lò Rèn hiện mục **Codex → Claude** và chuyển cuộn thư một lần nếu hai phiên có thành viên được xác định. Khi chưa xác định được thành viên, hoạt động hiển thị tên provider hoặc tên phiên gốc và vẫn mở được liên kết. Hai bot dùng cùng provider được nhận diện qua ID thành viên gắn với phiên. Kết quả đến muộn sau reconnect vẫn xuất hiện trong lịch sử. Các mục lịch sử cũ mở được bằng chuột, phím hoặc danh sách hoạt động.

## Luồng lưu sẵn

Ví dụ luồng **Làm tính năng nhỏ** có ba bước do chủ dự án cấu hình.

| Bước         | Người nhận ví dụ | Kết quả cần bàn giao                            | Chuyển tiếp                |
| ------------ | ---------------- | ----------------------------------------------- | -------------------------- |
| Lên kế hoạch | Claude           | Kế hoạch và tệp dự kiến đổi                     | Cần anh duyệt              |
| Triển khai   | Codex            | Tóm tắt thay đổi và kết quả test                | Tự động sau khi thành công |
| Kiểm tra     | AGY              | Phát hiện, trạng thái test và liên kết tới diff | Kết thúc luồng             |

Trước khi chạy, xem trước từng bước, sửa người nhận nếu cần và đặt mục tiêu chung. Khi chờ duyệt, mở kết quả của bước vừa xong rồi chọn **Duyệt và tiếp tục** hoặc **Dừng luồng**. Khi bước lỗi, xem lý do và chọn **Chạy lại bước** sau khi khắc phục. Nếu người nhận không còn khả dụng, anh có thể xác nhận người nhận thay thế cho lần chạy tiếp theo của bước đó. Những lần hoàn thành trước vẫn hiện trong lịch sử. Khi đóng rồi mở lại app, tiến độ và quyết định duyệt lấy từ server.
