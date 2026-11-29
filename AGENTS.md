# Hướng dẫn làm việc với Harness_tnaw

Áp dụng cho toàn bộ repo. Đọc hướng dẫn trong thư mục con nếu có trước khi sửa các tệp ở đó.

## Mục tiêu sản phẩm

- Xây dựng một harness cho agent từ nhiều nhà cung cấp cùng làm việc. Luồng chính gồm giao việc, hỏi lại, trả kết quả và theo dõi tiến độ. Codex và Claude là cặp đầu tiên để kiểm chứng luồng này.
- Giao diện mặc định dùng Tiếng Việt và cho phép chuyển sang English. Khi thêm hoặc sửa nội dung hiển thị, cập nhật cả hai ngôn ngữ. Giữ nguyên nội dung tin nhắn và kết quả của agent khi đổi ngôn ngữ giao diện.
- Dùng bản phân tích T3 Code 0.1.11 làm tham chiếu. Hướng triển khai và phạm vi kết nối CLI bên ngoài sẽ theo thiết kế được chủ repo duyệt.

## Quy trình thay đổi

- Đọc mã nguồn và tài liệu liên quan trước khi sửa. Giữ các thay đổi sẵn có của người dùng và giới hạn diff trong phạm vi yêu cầu.
- Trước khi thiết kế tính năng, thành phần, UI hoặc thay đổi hành vi, dùng skill `brainstorming`. Chỉ viết code sau khi chủ repo duyệt thiết kế. Với công việc nhiều bước, dùng `writing-plans` sau khi thiết kế được duyệt.
- Khi làm luồng liên provider, kiểm tra cả giao việc và phản hồi. Ghi rõ cách xác minh trạng thái sau khi tải lại, retry hoặc gặp lỗi nếu thay đổi có tác động đến các trường hợp đó.
- Dùng lại test và quy trình kiểm tra có sẵn. Trước khi báo hoàn tất, kiểm tra diff và chạy các kiểm tra phù hợp. Báo rõ phần đã xác minh và phần còn thiếu.

## Git và dữ liệu

- Với mỗi tác vụ có thay đổi trong repo, sau khi hoàn tất và kiểm tra, stage đúng phần thay đổi của tác vụ đó và tạo commit riêng. Viết thông điệp commit bằng tiếng Việt, mô tả cụ thể thay đổi.
- Tự động push commit lên nhánh theo dõi trên remote ngay sau khi commit. Quy tắc này áp dụng cho từng tác vụ đã hoàn thành mà không cần chờ chủ repo nhắc. Nếu push thất bại, giữ commit cục bộ và báo rõ lỗi.
- Giữ token, file cấu hình chứa bí mật, dữ liệu phiên agent, log thực tế và artifact máy cục bộ ngoài Git.
