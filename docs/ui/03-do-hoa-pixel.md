# Hướng đồ họa pixel — Cổ Tự (Black Myth: Wukong)

Giao diện phòng điều phối của `Harness_tnaw` sử dụng chủ đề **Cổ Tự (Black Myth: Wukong)** — English: **Ancient Temple** — kết hợp bản đồ nền pixel `16:9` vẽ qua `<canvas>` và lớp thực thể tương tác React/HTML theo **Cơ chế 2: Triệu hồi & Phân thân (`Summon & Clone`)**. Xem thiết kế tổng thể tại [Thiết kế Cổ Tự (Black Myth: Wukong)](./07-thiet-ke-co-tu-wukong.md) và cấu hình tập trung tại [`pixelAssets.ts`](../../apps/web/src/components/forge/assets/pixelAssets.ts).

## Bối cảnh và bố cục

Cổ Tự là một sân miếu cổ nhìn từ trên xuống theo góc 3/4, lát đá rêu phong phủ sương, cột gỗ sơn đỏ và mái cổ ở cạnh trên. Tại tâm sân `(50%, 55%)` là **Miếu Thổ Địa** tỏa ánh sáng vàng, đóng vai trò điểm neo cho quỹ đạo đốm sáng linh hồn (`orbRadiusXPercent: 12`, `orbRadiusYPercent: 15`) và tâm tìm kiếm phân thân.

- **Bản đồ nền**: `temple-base-map.png`, kích thước `384×216` px (tỉ lệ `16:9` khớp `.forge-room-grid` trong [`index.css`](../../apps/web/src/index.css)).
- **6 trạm làm việc (`WorkSlots`)** cố định quanh sân, không vẽ sẵn nhân vật trên ảnh nền:
  - Bên trái (`code`): `code_1` `(23%, 58%)`, `code_2` `(25%, 75%)`.
  - Phía trên (`read`): `read_1` `(33%, 42%)`, `read_2` `(67%, 42%)`.
  - Bên phải (`run`): `run_1` `(79%, 59%)`, `run_2` `(73%, 75%)`.

| Mục đích (`--color-forge-*`)            | Mã màu trong `index.css` |
| --------------------------------------- | ------------------------ |
| Nền ứng dụng (`bg`)                     | `#121417`                |
| Bề mặt đá rêu (`surface`)               | `#1d2125`                |
| Bề mặt nổi (`surface-raised`)           | `#272d32`                |
| Bề mặt chìm (`surface-deep`)            | `#171a1d`                |
| Viền đá cổ (`border`)                   | `#485156`                |
| Chữ chính (`ink`)                       | `#f3ebdc`                |
| Chữ phụ (`ink-muted` / `ink-subtle`)    | `#cfc7b8` / `#b8b0a0`    |
| Vàng Miếu Thổ Địa (`ember`)             | `#e8b85a`                |
| Đỏ chu sa (`danger` / `danger-ink`)     | `#d95b50` / `#ffb5ad`    |
| Hào quang Codex / `iron`                | `#5ce0c8`                |
| Hào quang Claude / `copper`             | `#f0a35c`                |
| Hào quang Antigravity (AGY) / `crystal` | `#b996f7`                |

Các nhà cung cấp khác nhận màu hào quang tất định theo cặp `(providerLabel, memberId)` từ bảng 6 màu tương phản cao (`#6AD3D6`, `#E8B85A`, `#F07A7A`, `#8CD97C`, `#78A9FF`, `#F08AC8`).

## Mẫu nhân vật Wukong

Ba lớp nhân vật giữ nguyên khóa `spriteId` trong hợp đồng (`iron` | `copper` | `crystal`) để tương thích dữ liệu cũ, tên và vai trò lưu độc lập với sprite:

| `spriteId` | Nhân vật (VN / EN)             | Vai trò trạm | Tệp spritesheet        | Tạo hình                                        |
| ---------- | ------------------------------ | ------------ | ---------------------- | ----------------------------------------------- |
| `iron`     | Thiên Mệnh Nhân / Destined One | `code`       | `wukong-destined.png`  | Chiến binh hầu vương cầm Gậy Như Ý              |
| `copper`   | Đạo Sĩ / Taoist Sage           | `read`       | `wukong-taoist.png`    | Đạo bào cổ cầm cuộn trục / kinh thư             |
| `crystal`  | Luyện Đan Sư / Alchemist       | `run`        | `wukong-alchemist.png` | Áo bào luyện đan bên hồ lô / đan dược phát sáng |

Mỗi spritesheet nhân vật là PNG nền trong suốt kích thước `192×48` px, gồm 4 khung ngang `48×48` px: `[0: đứng/chờ, 1: làm việc 1, 2: làm việc 2, 3: nhận việc/triệu hồi]`.

## Cơ chế 2: Triệu hồi & Phân thân (`Summon & Clone`)

Sân Cổ Tự ánh xạ trạng thái phiên thật sang 5 trạng thái hiển thị (`AgentVisualState`) trong [`forgeSceneState.ts`](../../apps/web/src/components/forge/forgeSceneState.ts):

| Trạng thái hiển thị | Điều kiện và phản hồi trên sân                                                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DORMANT`           | Bot đang `idle`, `stopped` hoặc `interrupted` ẩn khỏi sân để giữ sân thoáng; luôn hiển thị, chọn và giao việc được trong **Danh sách bot** ở cột phải                        |
| `SUMMONING`         | Khi bot bắt đầu `starting` hoặc `running`, phát hiệu ứng `summon-fx.png` (`240×48` px, 5 khung `48×48` px, chạy `0 → 4` trong `800ms`) tại vị trí được cấp                   |
| `ACTIVE`            | Giữ nguyên hình tại trạm khớp vai trò (`code`/`read`/`run`), hoặc chuyển sang trạm trống bất kỳ. Nếu bot có thêm phiên `awaiting_*`, giữ tại trạm kèm huy hiệu cảnh báo      |
| `DISMISSING`        | Khi bot hoàn thành quá hạn giữ `30s`, bị dừng/ngắt hoặc người dùng bấm **Ẩn khỏi sân** trên lỗi, chạy ngược `summon-fx.png` (`4 → 0` trong `600ms`) rồi về `DORMANT`         |
| `SOUL_ORB`          | Bot không có phiên chạy nhưng cần xử lý thu nhỏ thành đốm sáng (`soul-orbs.png`, `48×16` px) xếp đều trên vòng elip quanh Miếu Thổ Địa (vượt 12 đốm mở vòng thứ hai `1.45×`) |

- **Phân thân tràn slot (`isClone`)**: Khi cả 6 `WorkSlots` đều bận, bot từ thứ 7 trở đi dùng chính sprite của lớp nhân vật nhưng hiển thị bán trong suốt (`opacity-80`), viền hào quang theo nhà cung cấp và huy hiệu/nhãn **Phân thân** (`Clone`). Tọa độ được cấp tất định bằng tìm kiếm xoắn ốc trên lưới `11×6` quanh Miếu Thổ Địa (tránh tâm miếu và các trạm).
- **3 biến thể `soul-orbs.png`** (`16×16` px mỗi biến thể):
  - Khung `0` (`#F0B95B` — `attention`): `awaiting_approval`, `awaiting_input`.
  - Khung `1` (`#6AD3D6` — `waiting`): `waiting_subtask`.
  - Khung `2` (`#E05A4F` — `error`): `error`, `misconfigured` (có nút **Ẩn khỏi sân** lưu cục bộ theo chữ ký lỗi và tự hiện lại khi phát sinh lỗi mới).
- **Bàn giao (`handoffs`)**: Khi cả nguồn và đích đều hiện trên sân, vẽ đường cung và cuộn thư `scroll.png` (`32×16` px, 2 khung `16×16` px) chạy một lượt rồi dừng; nếu một trong hai bên đang `DORMANT`, chuyển sang hiển thị dạng `feed-only`.

## Bộ asset và quy tắc hiệu năng

Toàn bộ asset nằm trong `apps/web/src/components/forge/assets/`:

- `temple-base-map.png` (`384×216` px): bản đồ nền Cổ Tự `16:9`.
- `wukong-destined.png`, `wukong-taoist.png`, `wukong-alchemist.png` (`192×48` px): 3 spritesheet nhân vật, 4 khung `48×48` px.
- `summon-fx.png` (`240×48` px): 5 khung hiệu ứng triệu hồi / tan biến `48×48` px.
- `soul-orbs.png` (`48×16` px): 3 biến thể đốm sáng linh hồn `16×16` px.
- `scroll.png` (`32×16` px): 2 khung cuộn thư bàn giao `16×16` px.
- `status-icons.png` (`128×16` px): 8 biểu tượng trạng thái `16×16` px.

Quy tắc dựng hình và tiếp cận:

- Render bằng `image-rendering: pixelated` (`ctx.imageSmoothingEnabled = false`) để giữ cạnh pixel sắc nét ở tỉ lệ `16:9`.
- Không dùng vòng lặp vô hạn: bộ đếm đổi khung làm việc (`360ms`) chỉ chạy khi cửa sổ đang hiện (`document.hidden === false`), không bật giảm chuyển động (`reducedMotion === false`) và có bot `ACTIVE` đang `running`. Khi cửa sổ ẩn (`data-visibility="hidden"`), mọi bộ đếm và hiệu ứng chuyển tiếp tạm dừng.
- Chế độ **Giảm chuyển động** (`data-motion-mode="reduced"`) thay vòng lặp hoạt ảnh bằng khung tĩnh, vào thẳng `ACTIVE` / `DORMANT` không qua bước trung gian và giữ cuộn thư bàn giao đứng yên tại điểm giữa cung.
- Mọi thực thể trên sân, đốm sáng linh hồn và từng dòng trong **Danh sách bot** đều là `<button>` hỗ trợ `Tab` / `Enter` / `Escape`, `aria-label`, `aria-pressed` và đạt tương phản WCAG AA.
