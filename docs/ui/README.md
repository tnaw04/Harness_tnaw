# Lò Rèn của Harness_tnaw

Bản thảo để Nam Nguyen (`tnaw04`) duyệt trước khi triển khai. Lò Rèn là màn hình chính của ứng dụng desktop, nơi mỗi bot pixel đại diện cho một thành viên của đội và phản ánh trạng thái làm việc của phiên thật. Chủ dự án quyết định đội gồm những bot nào, ai nhận việc và bước nào cần người duyệt.

| Tài liệu                                                | Nội dung                                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------------------- |
| [Sản phẩm và phạm vi](./01-san-pham.md)                 | Mục tiêu, các phương án, phạm vi phát hành và cách đánh giá thành công      |
| [Màn hình và luồng thao tác](./02-man-hinh-va-luong.md) | Sơ đồ desktop, cấu hình đội, giao việc, bàn giao, phê duyệt và chạy lại     |
| [Hướng đồ họa pixel](./03-do-hoa-pixel.md)              | Concept, bảng màu, thiết kế nhân vật, hoạt ảnh và yêu cầu bàn giao asset    |
| [Kiến trúc và cấu trúc thư mục](./04-kien-truc.md)      | Nguồn dữ liệu, ranh giới client/server, hợp đồng API, dữ liệu và phục hồi   |
| [Kế hoạch triển khai](./05-ke-hoach-trien-khai.md)      | Các tác vụ theo đợt, đường dẫn, phụ thuộc, lệnh kiểm tra và điểm nghiệm thu |
| [Ma trận nghiệm thu](./06-nghiem-thu.md)                | Kịch bản desktop, provider thật, đồng bộ, quyền, thiết kế và hiệu năng      |

Đọc từ [phạm vi](./01-san-pham.md) đến [kế hoạch](./05-ke-hoach-trien-khai.md) để duyệt toàn bộ hướng triển khai. Cấu hình đề xuất cho bản đầu là Lò Rèn làm màn hình chính trên Linux, đội tùy chỉnh theo dự án và giao việc trực tiếp. Phần luồng nhiều bước có thiết kế và kế hoạch riêng trong cùng bộ tài liệu.

Ý tưởng và định hướng dự án thuộc về Nam Nguyen (`tnaw04`). Xem [quy tắc làm việc của repo](../../AGENTS.md).
