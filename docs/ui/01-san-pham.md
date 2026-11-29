# Sản phẩm và phạm vi

**Trạng thái bản thảo** · Chờ duyệt thiết kế

**Mục tiêu** · Mở Harness desktop, nhìn được đội đang làm gì, giao đúng việc cho đúng bot và can thiệp khi cần.

## Việc người dùng làm được

1. Mở Lò Rèn và thấy danh sách thành viên của dự án, bot nào rảnh, đang xử lý, chờ phê duyệt, chờ trả lời hoặc gặp lỗi.
2. Tự tạo thành viên bằng một CLI đã kết nối, chọn instance và model, đặt tên hiển thị, vai trò, chỉ dẫn và tạo hình. Có thể tạo nhiều thành viên dùng cùng một CLI.
3. Giao mục tiêu cho một thành viên và mở phiên của tác vụ ngay từ phòng. Quyền chạy, xem diff, dừng và phê duyệt dùng cơ chế của Harness.
4. Xem một bàn giao thật giữa hai phiên. Mở mục bàn giao để đọc mục tiêu, xem bot nhận và theo dõi kết quả.
5. Lưu luồng tuần tự theo dự án, chọn người nhận ở mỗi bước và chọn bước tiếp nối tự động hay khi chủ dự án duyệt. Đây là phạm vi sau bản đầu.

Codex, Claude và Antigravity (`agy`) là ba CLI dùng để nghiệm thu. Danh sách người nhận lấy các instance và model đã bật trong dự án. Vai trò là cấu hình của thành viên. Ví dụ anh có thể đặt Codex review, Claude triển khai và AGY chạy test, rồi đổi cách phân vai cho dự án khác.

## Các phương án giao diện

| Phương án                             | Trải nghiệm                                                   | Điểm cần cân nhắc                                      |
| ------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| Phòng làm việc pixel làm trang chính  | Mở desktop thấy đội, bấm vào thành viên để xem hoặc giao việc | Cần đường tắt về phiên và bố cục thay thế ở cửa sổ hẹp |
| Phòng pixel trong một tab             | Theo dõi đội khi chủ động mở tab                              | Ít xuất hiện trong luồng làm việc thường ngày          |
| Chân dung pixel trong danh sách phiên | Đọc danh sách nhanh, chi phí đồ họa thấp                      | Bàn giao giữa các bot ít trực quan                     |

Đề xuất dùng **phòng pixel làm trang chính**, với nút **Phiên** để vào giao diện chat đầy đủ. Với người đã dùng Harness, lần mở Lò Rèn đầu tiên hiển thị dự án đang chọn và hướng dẫn thiết lập đội. Các liên kết mở trực tiếp một phiên vẫn mở đúng phiên.

## Các đợt bàn giao

| Đợt                    | Bản dùng được                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| 1. Phòng pixel         | Màn hình desktop, dự án đang chọn, phòng và trạng thái trống, cơ chế mở phiên và xem danh sách        |
| 2. Cấu hình đội        | Lưu đội riêng cho từng dự án. Tạo, sửa, lưu trữ thành viên và kiểm tra provider/model                 |
| 3. Giao việc trực tiếp | Giao việc từ bot, theo dõi trạng thái, xử lý yêu cầu, xem kết quả và bàn giao giữa các phiên liên kết |
| 4. Luồng nhiều bước    | Lưu mẫu, chạy tuần tự, giữ bước duyệt, xử lý lỗi và tiếp tục sau khi khởi động lại                    |
| 5. Hoàn thiện desktop  | Chạy thử CLI thật, kiểm tra phục hồi, chỉnh hiệu năng và phát hành ứng dụng Linux                     |

**Bản đầu cho người dùng** gồm đợt 1–3 đã qua các ca nghiệm thu desktop tương ứng. Đợt 4 mở rộng cùng mô hình đội và task. Phạm vi sau đó như bản đồ tùy chỉnh, chạy nhiều nhánh của một workflow và đội trải trên nhiều môi trường cần đánh giá riêng.

## Điều kiện duyệt

- Tạo hai bot dùng cùng một CLI với vai trò khác nhau và giao đúng bot đã chọn.
- Khi agent đang hỏi, chờ quyền hoặc lỗi, nhìn phòng hiểu được trạng thái và mở được hành động tương ứng.
- Sau khi tải lại desktop, nhận ra đúng phiên đang chạy và truy cập đúng kết quả đã lưu.
- Chuyển tiếng Việt và English mà vẫn giữ nội dung tác vụ và tên do người dùng đặt.

Tham khảo cách thể hiện hoạt động theo phiên và bàn giao trên [Pixel Agents](https://github.com/pablodelucca/pixel-agents) và [Munder Difflin](https://github.com/HarnessMD/munder-difflin).
