# Phòng điều phối Cổ Tự & Hội Bàn Tròn của Harness_tnaw

Bộ tài liệu thiết kế giao diện phòng điều phối của `Harness_tnaw` do Nam Nguyen (`tnaw04`) định hướng. Màn hình chính hỗ trợ chuyển đổi trực tiếp giữa hai chủ đề pixel-art — **Cổ Tự (Black Myth: Wukong / Ancient Temple)** mặc định và **Hội Bàn Tròn (Elden Ring / Roundtable Hold)** — nơi triệu hồi các bot pixel đại diện cho thành viên trong đội và phản ánh trực tiếp trạng thái làm việc của phiên thật. Chủ dự án quyết định đội gồm những bot nào, ai nhận việc và bước nào cần người duyệt.

| Tài liệu                                                                                       | Nội dung                                                                                      |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [Sản phẩm và phạm vi](./01-san-pham.md)                                                        | Mục tiêu, các phương án, phạm vi phát hành và cách đánh giá thành công                        |
| [Màn hình và luồng thao tác](./02-man-hinh-va-luong.md)                                        | Sơ đồ desktop, cấu hình đội, giao việc, bàn giao, phê duyệt và chạy lại                       |
| [Hướng đồ họa pixel](./03-do-hoa-pixel.md)                                                     | Bối cảnh Cổ Tự & Hội Bàn Tròn, bảng màu, lớp nhân vật, cơ chế Triệu hồi & Phân thân, bộ asset |
| [Kiến trúc và cấu trúc thư mục](./04-kien-truc.md)                                             | Nguồn dữ liệu, ranh giới client/server, hợp đồng API, dữ liệu và phục hồi                     |
| [Kế hoạch triển khai](./05-ke-hoach-trien-khai.md)                                             | Các tác vụ theo đợt, đường dẫn, phụ thuộc, lệnh kiểm tra và điểm nghiệm thu                   |
| [Ma trận nghiệm thu](./06-nghiem-thu.md)                                                       | Kịch bản desktop, provider thật, đồng bộ, quyền, thiết kế và hiệu năng                        |
| [Thiết kế Cổ Tự (Black Myth: Wukong)](./07-thiet-ke-co-tu-wukong.md)                           | Thiết kế chi tiết giao diện Cổ Tự và Cơ chế 2 (Triệu hồi & Phân thân)                         |
| [Thiết kế Hội Bàn Tròn (Elden Ring) & Đổi chủ đề](./08-thiet-ke-hoi-ban-tron-va-doi-chu-de.md) | Thiết kế chủ đề thứ hai Hội Bàn Tròn, registry chủ đề tĩnh và bộ chuyển chủ đề trực tiếp      |
| [Thiết kế logo linh vật Harness_tnaw](./09-thiet-ke-logo-harness-tnaw.md)                      | Thay logo T3 trong ứng dụng bằng linh vật sao biển pixel `Harness_tnaw` và ảnh khởi động      |

Xem [Thiết kế Cổ Tự (Black Myth: Wukong)](./07-thiet-ke-co-tu-wukong.md) và [Thiết kế Hội Bàn Tròn (Elden Ring) & Đổi chủ đề](./08-thiet-ke-hoi-ban-tron-va-doi-chu-de.md) cùng bộ tài liệu từ [phạm vi](./01-san-pham.md) đến [kế hoạch](./05-ke-hoach-trien-khai.md) để đối chiếu cấu trúc giao diện, bảng màu, nhân vật và cơ chế vận hành hiện hành.

Ý tưởng và định hướng dự án thuộc về Nam Nguyen (`tnaw04`). Xem [quy tắc làm việc của repo](../../AGENTS.md).
