# Hướng đồ họa pixel

![Concept Lò Rèn với bot sắt mắt xanh, bot đồng ở bàn bản thảo và drone tím cạnh trạm pha lê](./assets/lo-ren-concept.png)

Ảnh concept minh họa bối cảnh, tạo hình và cách thể hiện bàn giao. Phiên bản chạy trong app dùng sprite và tile tách lớp để đổi vị trí bot, đổi trạng thái và thêm thành viên.

## Bối cảnh và bố cục

Lò Rèn là một xưởng máy dưới hầm đá, nhìn từ trên xuống theo góc 3/4. Lò than tạo mảng sáng chính. Bàn rèn, bàn bản thảo và trạm pha lê là ba điểm nhận diện trong phòng. Giữ một khoảng sàn giữa các trạm để cuộn thư và các bot dễ đọc ở kích thước nhỏ. Chủ đề dark fantasy lấy cảm hứng từ bầu không khí Gothic của Dark Souls. Tạo hình, bản đồ, vật dụng và âm thanh được thiết kế riêng cho Harness.

| Mục đích             | Màu đề xuất            |
| -------------------- | ---------------------- |
| Nền ứng dụng         | Than đen `#141316`     |
| Nền bảng và đá       | Xám đá `#24232B`       |
| Viền và tách lớp     | Xám tro `#52505D`      |
| Chữ chính            | Trắng ngà `#F4EBDD`    |
| Lò than và nút chính | Hổ phách `#F2AC61`     |
| Bot sắt              | Xanh lam lục `#74D6D0` |
| Bot đồng             | Đồng `#DE975F`         |
| Drone pha lê         | Tím `#C6A2F4`          |

## Mẫu nhân vật

| Mẫu                         | Nhận dạng                              | Hoạt ảnh làm việc         |
| --------------------------- | -------------------------------------- | ------------------------- |
| Bot sắt, gợi ý cho Codex    | Đầu vuông, mắt xanh lam lục và tay rèn | Gõ nhịp tại bàn           |
| Bot đồng, gợi ý cho Claude  | Đầu tròn, mắt hổ phách và bàn bản thảo | Lật bản thảo hoặc ghi chú |
| Drone pha lê, gợi ý cho AGY | Thân lục giác lơ lửng và mắt tím       | Quét một vệt sáng ngắn    |

Tên, vai trò và sprite lưu độc lập. Mỗi thành viên có nhãn văn bản để phân biệt cả khi chọn cùng sprite. Nếu phòng đầy, xếp các thành viên tiếp theo vào cụm có nút mở danh sách đầy đủ.

## Trạng thái và chuyển động

| Trạng thái                | Phản hồi trong phòng                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| Rảnh hoặc đã nối provider | Tư thế đứng và biểu tượng rảnh                                                                      |
| Đã nhận, đang khởi động   | Biểu tượng đồng hồ cát kèm nhãn                                                                     |
| Đang chạy                 | Hoạt ảnh ngắn tại trạm                                                                              |
| Chờ trả lời hoặc quyền    | Biểu tượng câu hỏi hoặc khiên, kèm nhãn phân biệt                                                   |
| Chờ tác vụ con            | Nhãn **Đang chờ bot khác**                                                                          |
| Xong                      | Dấu xác nhận xuất hiện một lần, kết quả còn trong lịch sử                                           |
| Lỗi, bị ngắt hoặc dừng    | Biểu tượng tương ứng và liên kết tới chi tiết                                                       |
| Bàn giao đã xác nhận      | Cuộn thư đi từ bot gửi tới bot nhận. Nếu một đầu không có avatar, hiển thị mục trong dòng hoạt động |

Đề xuất tile gốc 16×16 px và sprite 32×32 px. Render mảng pixel theo bội số nguyên với lọc nearest-neighbor. UI bên ngoài cảnh dùng chữ giao diện đầy đủ dấu tiếng Việt, và nút/văn bản đạt tương phản WCAG AA khi đứng trên bề mặt của mình. Cài đặt giảm chuyển động thay vòng lặp bằng khung tĩnh và chuyển cuộn thư bằng biểu tượng. Dừng render động khi cửa sổ ẩn. Mọi trạng thái quan trọng có chữ, biểu tượng và có thể đọc bằng công nghệ hỗ trợ.

## Bàn giao hình ảnh

- Một tile sheet nền và layer vật dụng theo sơ đồ phòng, tối ưu cho cảnh nhỏ.
- Ba sprite sheet trong suốt với khung rảnh, làm việc và nhận việc. Dùng chung bộ biểu tượng trạng thái.
- Một sprite cuộn thư, điểm xuất phát và điểm đến theo ô trạm.
- Ảnh minh họa trạng thái trống, đầy đội, yếu kết nối và chế độ giảm chuyển động trong lần nghiệm thu UI.

<details>
<summary>Prompt concept dùng với ImageGen</summary>

> Use case: stylized-concept. Create a single original wide landscape pixel-art concept illustration for the 'Lò Rèn' operations room of Harness_tnaw, a Linux desktop app for coding agents. Show an enclosed dark-fantasy workshop from a crisp orthographic 3/4 top-down perspective with a visible square tile grid, pale charcoal masonry, a warm ember forge as central focus, a desk with scrolls and a purple crystal station. Three small, distinctly shaped friendly mechanical familiars with subtly animated-looking poses: left square iron automaton with cyan eyes at an anvil (Codex), upper right copper round-headed robot with amber eyes at a scribe desk (Claude), lower right compact floating hexagonal drone with violet eye by the violet crystal workbench (AGY). A single glowing rolled parchment moves along a short dotted arc between the first two robots, a visual of handing off work. Robots are the clear focal points and should be legible at thumbnail scale. Rich but restrained charcoal, copper, amber, teal, violet palette. Show only the scene, no border or window chrome, no UI, no letters, no text, no logos, no watermark. Use deliberate visible pixel clusters and crisp nearest-neighbor look, 16-bit RPG art and restrained dithering, no blurring or photorealism. Mood of a quiet Gothic dungeon at night. Original setting, characters, props and layout.

</details>
