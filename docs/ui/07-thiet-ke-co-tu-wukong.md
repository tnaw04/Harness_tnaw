# Thiết kế giao diện Cổ Tự (Black Myth: Wukong) và Cơ chế Triệu hồi & Phân thân

**Trạng thái** · Đã duyệt thiết kế  
**Chủ dự án** · Nam Nguyen (`tnaw04`)  
**Tham chiếu** · Bộ thiết kế ý tưởng từ `Kit.pdf` và hệ thống phòng pixel hiện có tại `apps/web/src/components/forge/`

---

## 1. Mục tiêu và lý do

Thay thế chủ đề **Lò Rèn** hiện tại của `Harness_tnaw` bằng chủ đề **Black Myth: Wukong — "Hắc Thần Thoại / Cổ Tự"**, đồng thời đổi cơ chế đặt nhân vật cố định sang **Cơ chế 2: Triệu hồi & Phân thân (`Summon & Clone`)**.

Thay đổi này giải quyết hai hạn chế rõ rệt của giao diện hiện tại:

1. **Thẩm mỹ và độ nhận diện**: bộ tile 16×16 thủ công theo chủ đề lò rèn chưa đạt chiều sâu không gian và không còn khớp phong cách chủ dự án muốn theo đuổi.
2. **Mở rộng khi nhiều agent chạy song song**: cơ chế 6 trạm cố định cộng cụm tràn `+N` hiện tại vừa bị các bot đang rảnh chiếm hết chỗ trên bản đồ, vừa giấu mất các bot đang chạy từ thứ 7 trở đi vào danh sách ngoài sân.

---

## 2. Phạm vi, ngoài phạm vi và điều tối kỵ

### Mục tiêu (Goals)

- Thay hoàn toàn bối cảnh và tạo hình nhân vật của màn hình phòng sang **Cổ Tự (Black Myth: Wukong)** với bộ asset pixel-art mới sinh bằng **PixelLab MCP** (trong ngân sách dự toán `12–18 / 40` lượt của gói trial).
- Triển khai đầy đủ **Cơ chế 2: Triệu hồi & Phân thân (`Summon & Clone`)** gồm 5 trạng thái hiển thị (`DORMANT`, `SUMMONING`, `ACTIVE`, `DISMISSING`, `SOUL_ORB`), 6 trạm làm việc (`WorkSlots`) theo vai trò, phân thân tràn slot bằng tìm kiếm xoắn ốc tất định quanh Miếu Thổ Địa, và đốm sáng linh hồn cho các bot đang giữ phiên/chờ xử lý/lỗi.
- Bổ sung **Danh sách bot** trực tiếp trong cột phải của `ForgePage` (phía trên phần chi tiết bot đang chọn) để các bot `DORMANT` luôn nhìn thấy, chọn được và giao việc được ngay mà không cần rời màn hình Cổ Tự.
- Giữ tương thích ngược 100% với dữ liệu đội, phiên, bàn giao và luồng nhiều bước đã lưu trong SQLite (không đổi schema DB hay hợp đồng RPC `packages/contracts/src/agentForge.ts`).
- Cập nhật tên hiển thị từ "Lò Rèn" sang **"Cổ Tự"** (English: **"Ancient Temple"**) trên tất cả bề mặt UI liên quan và đồng bộ đầy đủ chuỗi dịch (mặc định Tiếng Việt, chuyển sang English giữ nguyên tên/nội dung tác vụ người dùng).

### Ngoài phạm vi (Non-goals)

- Không xây nút chuyển đổi nhiều chủ đề trong đợt này (không sinh thêm bộ Elden Ring, Bloodborne hay giữ song song Lò Rèn).
- Không xây trình chỉnh sửa bản đồ kéo-thả nội thất, chia nhiều phòng (Room Tabs) hay camera pan/zoom.
- Không đổi đường dẫn URL `/forge`, khóa hợp đồng RPC, tên bảng SQLite hay tên subcommand CLI `harness forge` để tránh vỡ liên kết và kịch bản cũ.
- Không bổ sung màn hình phòng pixel cho ứng dụng di động (`apps/mobile` hiện chưa có bề mặt này).
- Không sinh nhạc nền hay hiệu ứng âm thanh mới bằng PixelLab (tài khoản `trial` không mở `create_music` và `create_sound_effect`).

### Điều tối kỵ (Anti-goals)

- Không chạy vòng lặp vẽ lại liên tục (`requestAnimationFrame` hoặc timer vĩnh viễn khi sân đang yên) gây tăng tải GPU trên màn hình tần số quét cao.
- Không ẩn các bot đang ở trạng thái cần chú ý (`awaiting_approval`, `awaiting_input`, `waiting_subtask`, `error`, `misconfigured`) vào `DORMANT` khi chưa được xử lý hoặc chưa được người dùng xác nhận ẩn cảnh báo lỗi.
- Không dùng `Math.random()` để chọn tọa độ Phân thân hay `SOUL_ORB` (tránh nhảy vị trí khi re-render và làm sai lệch kiểm thử).
- Không làm mất luồng chọn hoặc giao việc cho bot `DORMANT` ở cả cửa sổ rộng lẫn cửa sổ hẹp (`< 64rem`).

---

## 3. Ràng buộc kỹ thuật

- **Ngân sách và quyền PixelLab MCP**: tài khoản hiện tại ở gói `trial`, còn **40 lượt sinh** (`0/40` đã dùng). Các công cụ `create_room` và `create_topdown_tileset(mode="pro")` yêu cầu Tier 1+, vì vậy thiết kế chỉ dùng nhóm công cụ chạy được trên `trial`: `create_image_pixflux` (1 lượt/ảnh), `create_image_pixen` (1 lượt/ảnh nhỏ), `create_character` (`mode="v3"` 2 lượt/nhân vật, hoặc `standard` 1 lượt), và các thao tác xử lý/tối ưu cục bộ không tốn thêm lượt cho phân thân & đổi màu hào quang.
- **Hợp đồng dữ liệu**: giữ nguyên `spriteId: "iron" | "copper" | "crystal"` trong `packages/contracts/src/agentForge.ts`. Mọi thành viên cũ trong DB tự động hiển thị bằng tạo hình Cổ Tự tương ứng mà không cần migration.
- **Hiệu năng, Reduced Motion và Accessibility**:
  - Lọc pixel `image-rendering: pixelated` (nearest-neighbor).
  - Dừng toàn bộ interval khi cửa sổ ẩn (`document.hidden === true`) hoặc khi bật `reducedMotion`.
  - Mọi thực thể trên sân (nhân vật tại trạm, phân thân, đốm sáng linh hồn) và từng dòng trong danh sách bot là `<button>` hỗ trợ Tab/Enter/Escape, `aria-label`, `aria-pressed` và độ tương phản chữ đạt WCAG AA.
  - Tuân thủ các quy tắc lint hiện có của repo (`t3code/no-unreasoned-state-sync`, `shadcn/no-restyle`, `t3code/require-disposable-render`, `t3code/no-wall-clock-in-tests`, `t3code/no-real-time-wait-in-tests`).
- **Đa ngôn ngữ**: mọi văn bản hiển thị đi qua `<T>` / `useGT()`, chạy `vp run i18n:generate` và cập nhật bản dịch đầy đủ để đạt `vp run i18n:check`.

---

## 4. Các phương án đã cân nhắc

| Phương án                                                                             | Cách triển khai                                                                                                                                                                                                                        | Đánh đổi                                                                                                                                                                                       | Quyết định  |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| **A. Bản đồ nền 16:9 (PixelLab) + lớp thực thể React/HTML trên khung hybrid hiện có** | Sinh 1 bản đồ nền trống `384×216` px + 3 nhân vật + hiệu ứng triệu hồi + đốm sáng bằng PixelLab; `<canvas>` vẽ nền và hiệu ứng một lượt có điểm dừng; nhân vật, phân thân và `SOUL_ORB` là `<button>` định vị theo tọa độ `0.0 → 1.0`. | Ánh sáng và bố cục đồng nhất nhất, gọn trong ~14–18/40 lượt trial, giữ nguyên accessibility, chữ tiếng Việt sắc nét và đúng chuẩn GPU. Bố cục đồ đạc cố định theo bản đồ nền.                  | **Đã chọn** |
| **B. Ghép phòng từ tileset `standard` + prop lẻ vẽ lên Canvas**                       | Dùng `create_topdown_tileset(mode="standard")` kết hợp sinh riêng từng vật dụng rồi vẽ bằng ma trận tile.                                                                                                                              | Dễ sửa vị trí đồ đạc sau này, nhưng gói trial chỉ có `standard` nên độ liền mạch thấp và sinh lẻ đủ prop dễ tốn 25–35 lượt, khó đồng bộ tông màu.                                              | Không chọn  |
| **C. Engine Canvas / PixiJS thuần vẽ toàn bộ cảnh và chữ trong vòng lặp khung hình**  | Cài PixiJS hoặc tự chạy `requestAnimationFrame` vẽ cả sprite, bong bóng chữ và bắt click trên canvas.                                                                                                                                  | Thuận lợi cho hạt 60fps và pan/zoom map lớn, nhưng vi phạm quy tắc chống repaint GPU liên tục, làm mờ chữ tiếng Việt cỡ nhỏ, mất accessibility bàn phím và phải viết lại gần hết test browser. | Không chọn  |

---

## 5. Thiết kế chi tiết

### 5.1. Bộ Asset Kit — Cổ Tự (Black Myth: Wukong)

Toàn bộ asset tĩnh đặt dưới `apps/web/src/components/forge/assets/` và được khai báo tập trung qua `pixelAssets.ts`.

#### Bản đồ nền và cấu hình tọa độ

- **Tệp nền**: `temple-base-map.png`, kích thước `384×216` px (tỉ lệ `16:9`, thay cho `5:3` cũ trong `.forge-room-grid` của `apps/web/src/index.css`).
- **Bối cảnh**: góc nhìn 3/4 top-down, sân miếu cổ lát đá rêu phong phủ sương, cột gỗ sơn đỏ và mái cổ ở cạnh trên, rặng trúc cùng lá phong thu ở viền, **Miếu Thổ Địa** tỏa ánh sáng vàng tại tâm `(0.50, 0.50)`. Quanh sân có 6 khu vực trạm làm việc thoáng, **không vẽ sẵn nhân vật và không có chữ**:
  - Bên trái (`code_1`, `code_2`): 2 khu bệ đá / án cổ cho coder.
  - Phía trên (`read_1`, `read_2`): 2 bàn cuộn trục / giá kinh thư cho researcher.
  - Bên phải (`run_1`, `run_2`): 2 lò luyện đan / bệ pháp trận cho build, test và chạy lệnh.
- **Bản đồ tọa độ phần trăm (`0.0 → 1.0`)**:

```json
{
  "mapId": "wukong_ancient_temple",
  "canvasWidth": 384,
  "canvasHeight": 216,
  "centerShrine": { "x": 0.5, "y": 0.5, "orbRadiusX": 0.13, "orbRadiusY": 0.17 },
  "workSlots": [
    { "id": "code_1", "role": "code", "x": 0.2, "y": 0.38 },
    { "id": "code_2", "role": "code", "x": 0.2, "y": 0.68 },
    { "id": "read_1", "role": "read", "x": 0.36, "y": 0.24 },
    { "id": "read_2", "role": "read", "x": 0.64, "y": 0.24 },
    { "id": "run_1", "role": "run", "x": 0.8, "y": 0.38 },
    { "id": "run_2", "role": "run", "x": 0.8, "y": 0.68 }
  ]
}
```

_(Tọa độ chính xác sẽ được hiệu chỉnh khớp trực tiếp với ảnh nền sau khi hoàn tất bước sinh ảnh.)_

#### Nhân vật, phân thân, hiệu ứng và đốm sáng linh hồn

- **Ánh xạ 3 lớp nhân vật từ `spriteId` hiện có**:

| `spriteId` (giữ nguyên hợp đồng) | Lớp nhân vật (VN / EN)         | Vai trò trạm ưu tiên | Tạo hình                                        |
| -------------------------------- | ------------------------------ | -------------------- | ----------------------------------------------- |
| `iron`                           | Thiên Mệnh Nhân / Destined One | `code`               | Chiến binh hầu vương cầm Gậy Như Ý              |
| `copper`                         | Đạo Sĩ / Taoist Sage           | `read`               | Đạo bào cổ cầm cuộn trục / kinh thư             |
| `crystal`                        | Luyện Đan Sư / Alchemist       | `run`                | Áo bào luyện đan bên hồ lô / đan dược phát sáng |

- **Định dạng spritesheet nhân vật**: PNG nền trong suốt, 4 khung ngang kích thước vuông đồng nhất (`48×48` px mỗi khung, tổng `192×48` px): `[0: đứng/chờ, 1: làm việc khung 1, 2: làm việc khung 2, 3: tư thế nhận việc/triệu hồi]`.
- **Hiệu ứng Triệu hồi / Tan biến (`summon-fx.png`)**: 5 khung ngang `48×48` px trong suốt (tổng `240×48` px) mô tả cột sáng vàng và làn khói lông khỉ. `SUMMONING` chạy tuần tự khung `0 → 4` trong `0.8s`; `DISMISSING` chạy ngược `4 → 0` trong `0.6s`.
- **Đốm sáng linh hồn (`soul-orbs.png`)**: 3 biến thể `16×16` px trong suốt (tổng `48×16` px):
  - Khung `0` (vàng hổ phách `#F0B95B`): chờ duyệt / chờ trả lời (`awaiting_approval`, `awaiting_input`).
  - Khung `1` (xanh ngọc linh khí `#6AD3D6`): đang chờ bot khác (`waiting_subtask`).
  - Khung `2` (đỏ chu sa `#E05A4F`): lỗi / thiếu cấu hình (`error`, `misconfigured`).
- **Phân thân tràn slot và hào quang theo nhà cung cấp (xử lý bằng mã, `0` lượt PixelLab)**:
  - Mỗi bot có màu hào quang/viền tính tất định từ `providerLabel` (Codex `#5CE0C8`, Claude `#F0A35C`, Antigravity/AGY `#B996F7`, các provider khác lấy màu ổn định theo bảng 6 màu tương phản cao). Khi hai bot cùng nhà cung cấp và cùng lớp nhân vật, sắc độ viền phụ/huy hiệu số thứ tự giúp phân biệt ngay cùng nhãn tên.
  - Bot bị tràn vượt 6 trạm (`isClone: true`) dùng chính sprite của lớp nhân vật nhưng hiển thị bán trong suốt (`opacity: 0.78`) kèm viền hào quang linh khí và nhãn phân biệt "Phân thân" (`Clone`) trong thông tin tiếp cận (`aria-label`) và huy hiệu gọn.
- **Bảng màu chủ đề Cổ Tự (CSS tokens)**:
  - Nền chính `#121417`, bề mặt đá rêu `#1D2125`, bề mặt nổi `#272D32`, viền đá cổ `#485156`, chữ chính `#F3EBDC`, chữ phụ `#C6BEB0`, vàng Miếu Thổ Địa `#E8B85A`, đỏ chu sa cảnh báo `#D95B50`.

---

### 5.2. Máy trạng thái Triệu hồi & Phân thân (`SummonManager`)

Logic đặt trong module thuần (`forgeSceneState.ts` hoặc module tách riêng được `ForgeScene` gọi) để kiểm thử đơn vị không phụ thuộc DOM hay đồng hồ thật.

#### Ánh xạ 11 trạng thái phiên thật sang 5 trạng thái hiển thị

Hàm suy luận trạng thái hiển thị kiểm tra cả `member.status` lẫn danh sách `member.sessions` (để xử lý đúng bot chạy đồng thời nhiều phiên):

| Điều kiện từ dữ liệu phiên (`member`)                                                                                                       | `AgentVisualState`                                                                                                   | Hành vi trên sân Cổ Tự                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Có ít nhất 1 phiên đang `starting` hoặc `running` _(kể cả khi một phiên khác của cùng bot đang `awaiting_approval`/`awaiting_input`)_       | `SUMMONING` (`0.8s`) → `ACTIVE`                                                                                      | Khi mới chuyển vào từ `DORMANT` / `SOUL_ORB` / `DISMISSING`, phát chuỗi 5 khung triệu hồi tại vị trí được cấp rồi giữ `ACTIVE`. Nếu bot đồng thời có phiên `awaiting_approval` hoặc `awaiting_input`, vẫn đứng nguyên tại trạm/Phân thân và gắn biểu tượng + nhãn cảnh báo **Chờ duyệt / Chờ trả lời** nổi bật trên thẻ bot để không bị nhảy bàn giữa chừng. Ở chế độ `reducedMotion` hoặc lúc mới mở trang đã đang chạy sẵn, vào thẳng `ACTIVE`.                                                                                     |
| Không có phiên `running`/`starting`, và `member.status` là `awaiting_approval`, `awaiting_input` hoặc `waiting_subtask`                     | `SOUL_ORB`                                                                                                           | Trả ngay `WorkSlot` (nếu đang chiếm), thu nhỏ thành đốm sáng linh hồn trên vòng quanh Miếu Thổ Địa kèm biểu tượng và nhãn trạng thái để bấm mở xử lý ngay.                                                                                                                                                                                                                                                                                                                                                                            |
| Không có phiên `running`/`starting`, và `member.status` là `error` hoặc `misconfigured`                                                     | `SOUL_ORB` (cảnh báo đỏ) — hoặc `DORMANT` nếu lỗi đã được xác nhận ẩn                                                | Trả ngay `WorkSlot`, giữ hiện dưới dạng đốm sáng đỏ quanh Miếu Thổ Địa. Với `error`, khung chi tiết cung cấp nút **Đã xem / Ẩn khỏi sân** (lưu nhẹ trong `localStorage` theo khóa `project + memberId + sessionId + updatedAt`, không sửa DB/RPC); khi bấm sẽ chạy `DISMISSING` (`0.6s`) → `DORMANT`, và nếu phát sinh phiên lỗi mới hơn đốm đỏ sẽ tự hiện lại. Với `misconfigured`, nút **Sửa kết nối** giải quyết dứt điểm nguyên nhân (đồng thời có thể ẩn tạm theo chữ ký chuỗi `configError` hiện tại cho tới khi lỗi thay đổi). |
| Không có phiên `running`/`starting`, và `member.status` là `completed`                                                                      | Giữ `ACTIVE` tối đa **30 giây** kể từ `latestSession.updatedAt`, sau đó `DISMISSING` (`0.6s`) → `DORMANT`            | Cho người dùng kịp thấy dấu hoàn thành trên sân trước khi tự tan biến. Nếu lúc tải lại trang đã quá 30 giây thì vào thẳng `DORMANT` (không diễn lại hiệu ứng tan biến).                                                                                                                                                                                                                                                                                                                                                               |
| Không có phiên `running`/`starting`, và `member.status` là `idle`, `stopped` hoặc `interrupted` _(bao gồm khi người dùng bấm nút **Dừng**)_ | Nếu vừa rời `ACTIVE` / `SUMMONING` thì chạy `DISMISSING` (`0.6s`) → `DORMANT`; khi tải lại trang vào thẳng `DORMANT` | Ẩn hoàn toàn khỏi sân, chỉ hiển thị trong **Danh sách bot** ở cột phải (và màn hình **Danh sách đội**) cùng đầy đủ nút **Chạy lại** / **Mở phiên**.                                                                                                                                                                                                                                                                                                                                                                                   |

#### Quy tắc cấp phát trạm, phân thân và đốm sáng (tất định)

1. **Giữ ổn định vị trí**: Bot đang ở `ACTIVE`/`SUMMONING` tại một `WorkSlot` giữ nguyên trạm đó qua các lần cập nhật trạng thái cho đến khi rời `ACTIVE`.
2. **Ưu tiên đúng vai**: Bot mới vào `SUMMONING`/`ACTIVE` chọn trạm trống đầu tiên khớp `preferredRole` (`iron → code`, `copper → read`, `crystal → run`); nếu hết trạm cùng vai, chọn trạm trống còn lại theo thứ tự cố định.
3. **Tràn slot → Phân thân (`findFreeSpiralTile`)**: Khi cả 6 `WorkSlots` đều bận, bot thứ 7 trở đi nhận `isClone = true` và lấy ô trống gần tâm nhất theo **lưới xoắn ốc tất định** (ví dụ lưới `11×6` quanh `centerShrine`, bỏ qua ô Miếu Thổ Địa, các ô trùng 6 `WorkSlots` và các ô đã có phân thân khác). Thứ tự ưu tiên theo thời điểm hoạt động / thứ tự thành viên ổn định để vị trí không nhảy khi danh sách re-render.
4. **Vòng `SOUL_ORB`**: Các bot `SOUL_ORB` xếp đều theo góc trên quỹ đạo elip quanh `centerShrine` (`orbRadiusX`, `orbRadiusY`). Nếu số lượng vượt 12 đốm sáng, các đốm tiếp theo xếp trên vòng elip thứ hai lớn hơn nhẹ để không đè lên nhau.
5. **Cuộn thư bàn giao (`handoffs`)**:
   - Khi cả nguồn và đích đều đang hiện trên sân (`ACTIVE`, Phân thân hoặc `SOUL_ORB`), vẽ đường cung và cuộn thư nối đúng tọa độ phần trăm hiện tại của hai bot (chạy 1 lượt rồi dừng; tĩnh khi `reducedMotion`).
   - Khi một hoặc cả hai bên đang `DORMANT` (không có trên sân), chuyển sang chế độ `feed-only` (thẻ tóm tắt `A → B` phía trên sân và dòng Hoạt động dưới chân trang), giữ nguyên liên kết mở phiên bàn giao.

#### Kiểm soát hiệu năng GPU và đồng bộ trạng thái

- **Không có vòng lặp chạy nền vô hạn**:
  - Chỉ chạy interval đổi khung hoạt ảnh làm việc rời rạc (`~360ms`) khi `documentVisible && !reducedMotion && có ít nhất 1 bot ACTIVE đang running`.
  - Hiệu ứng `SUMMONING` (`0.8s`), `DISMISSING` (`0.6s`) và cuộn thư bàn giao chạy hữu hạn theo bước rời rạc rồi tự hủy timer ngay khi kết thúc.
  - Hạn 30 giây cho trạng thái `completed` dùng một `setTimeout` duy nhất hẹn tới mốc hết hạn sớm nhất kế tiếp (không polling).
- **Sau khi tải lại, mất kết nối hoặc chạy từ CLI**:
  - Trạng thái hiển thị luôn dẫn xuất từ dữ liệu phiên server qua `useLiveRefresh` hiện có; không phụ thuộc bộ nhớ tạm cục bộ để biết bot đang chạy hay chờ duyệt.
  - Khi `syncState === "disconnected"`, giữ nguyên vị trí gần nhất đã tải và khóa nút ghi như hiện nay.

---

### 5.3. Bố cục màn hình `ForgePage`

```text
+-------------------------------------------------------------------+
| [Cổ Tự] [Dự án v]           [Đội] [Luồng] [Phiên] [Giảm CĐ] [⚙]  |
+-----------------------------------------------+-------------------+
|                                               | Danh sách bot (N) |
|      [Đọc 1]                [Đọc 2]           | ● Codex · Đang..  |
|  [Code 1]         ( Miếu Thổ Địa )   [Run 1]  | ◐ Claude · Chờ..  |
|                     ○    *    ○               | ○ AGY · Nghỉ      |
|  [Code 2]         [Phân thân tràn]   [Run 2]  |-------------------|
|                                               | Chi tiết bot chọn |
|   (gợi ý mảnh ở đáy nếu tất cả đang nghỉ)     | [Giao việc] [Mở]  |
+-----------------------------------------------+-------------------+
| Hoạt động: Codex → Claude: ...                     [Danh sách đội]|
+-------------------------------------------------------------------+
```

- **Màn hình rộng (`>= 64rem`)**:
  - Cột trái: sân Cổ Tự `16:9` (kèm panel luồng `workflowPanelSlot` bên dưới nếu mở). Khi dự án đã có bot nhưng tất cả đều `DORMANT`, sân hiển thị Miếu Thổ Địa yên tĩnh cùng một dải gợi ý nhỏ ở cạnh dưới (không che tâm sân) nhắc chọn bot ở **Danh sách bot** để triệu hồi.
  - Cột phải (`w-80`): chia hai phần dọc rõ ràng:
    - **Danh sách bot** (phần trên, chiều cao tối đa ~42%, cuộn độc lập): hiển thị tất cả thành viên đang hoạt động (kể cả `DORMANT`) với sprite nhỏ, tên, vai trò, nhãn trạng thái hiển thị (ví dụ `Đang chạy`, `Phân thân`, `Linh hồn · Chờ duyệt`, `Nghỉ`) và số phiên đang mở. Bấm vào bất kỳ dòng nào sẽ chọn bot đó để xem chi tiết / bấm **Giao việc** (triệu hồi ngay lên sân).
    - **Chi tiết bot đang chọn** (phần dưới, cuộn độc lập): giữ nguyên toàn bộ thao tác hiện có (`Giao việc`, `Dừng`, `Chạy lại`, `Xem yêu cầu`, `Trả lời`, `Mở phiên`, `Diff`, `Sửa kết nối`, chuyển đổi giữa nhiều phiên của cùng bot), bổ sung nút **Ẩn khỏi sân** (khi bot đang hiển thị đốm sáng đỏ `error` / `misconfigured`) để người dùng xác nhận đã xem và dọn gọn sân.
- **Cửa sổ hẹp (`< 64rem`)**:
  - Sân Cổ Tự hiển thị phía trên; bên dưới sân có dải **Danh sách bot** gọn (hoặc nút chuyển nhanh sang chế độ **Danh sách đội**) để các bot `DORMANT` vẫn truy cập được trực tiếp bằng một lần bấm.
  - Chọn bot trên sân hoặc trong danh sách mở ngăn chi tiết (`Sheet`) trượt từ phải; nhấn `Escape` đóng ngăn và trả focus về đúng nút đã mở.

---

### 5.4. Bề mặt bị ảnh hưởng và đa ngôn ngữ

| Bề mặt                        | Tệp chính                                                                                                                  | Thay đổi                                                                                                                                                                                                                                                                                   |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cảnh pixel & máy trạng thái   | `apps/web/src/components/forge/ForgeScene.tsx`, `forgeSceneState.ts`, `assets/*`                                           | Bộ asset Cổ Tự, `SummonManager`, phân thân xoắn ốc, vòng `SOUL_ORB`, hiệu ứng triệu hồi/tan biến 1 lượt                                                                                                                                                                                    |
| Trang chính & cấu hình đội    | `ForgePage.tsx`, `ForgeTeamDialog.tsx`, `ForgeAssignDialog.tsx`, `apps/web/src/routes/_chat.forge.tsx`                     | Bổ sung Danh sách bot ở cột phải, cập nhật nhãn 3 lớp nhân vật và tiêu đề "Cổ Tự"                                                                                                                                                                                                          |
| Thanh bên & Cài đặt khởi động | `apps/web/src/components/sidebar/SidebarChrome.tsx`, `DesktopStartupPageRow.tsx`                                           | Đổi nhãn "Lò Rèn" → "Cổ Tự" / "Ancient Temple"                                                                                                                                                                                                                                             |
| Kiểu dáng & màu sắc           | `apps/web/src/index.css`                                                                                                   | Tỉ lệ `.forge-room-grid` sang `16 / 9`, cập nhật bảng màu Cổ Tự đạt chuẩn tương phản                                                                                                                                                                                                       |
| CLI văn bản hiển thị          | `apps/server/src/cli/harnessForge.ts`                                                                                      | Cập nhật chuỗi mô tả hiển thị "Lò Rèn" → "Cổ Tự" / "Ancient Temple" (giữ nguyên tên lệnh)                                                                                                                                                                                                  |
| Bản dịch i18n                 | `apps/web/src/i18n/translations/*.json`                                                                                    | Chạy `vp run i18n:generate`, dịch đầy đủ `vi.json`, `en.json` và các locale còn lại, kiểm tra bằng `vp run i18n:check`                                                                                                                                                                     |
| Kiểm thử                      | `forgeSceneState.test.ts`, `ForgeScene.browser.test.tsx`, `ForgePage.browser.test.tsx`, `ForgeTeamDialog.browser.test.tsx` | Cập nhật và bổ sung ca kiểm thử cho 5 trạng thái `Summon & Clone`, 30s grace period, tràn > 6 bot thành phân thân, `SOUL_ORB`, ẩn đốm đỏ `error` và khôi phục sau tải lại, `interrupted → DORMANT`, bot đa phiên vừa chạy vừa chờ duyệt, `reducedMotion` và chọn bot `DORMANT` từ cột phải |
| Tài liệu UI                   | `docs/ui/README.md`, `docs/ui/03-do-hoa-pixel.md`                                                                          | Cập nhật đồng bộ sau khi hoàn tất triển khai                                                                                                                                                                                                                                               |

---

## 6. Phần để lại cho người triển khai

- Nội dung prompt chi tiết khi gọi PixelLab MCP, chọn ứng viên đẹp nhất trong hạn mức trial và bước đóng gói PNG spritesheet chuẩn kích thước/nền trong suốt.
- Tinh chỉnh tọa độ phần trăm `workSlots` và bán kính `centerShrine` khớp khít với hình `temple-base-map.png` thực tế.
- Chi tiết cài đặt timer chuyển trạng thái (`0.8s`, `0.6s`, `30s`) theo hướng tiêm clock / trạng thái thuần để qua toàn bộ quy tắc lint và test không dùng wall-clock.
- Tinh chỉnh kích thước phông chữ/khoảng đệm trên cột phải và cửa sổ hẹp để không bị tràn chữ ở cả Tiếng Việt và English.

---

## 7. Các điểm chốt mặc định đã được duyệt

1. **Tên hiển thị**: dùng **"Cổ Tự"** (Tiếng Việt) và **"Ancient Temple"** (English); giữ nguyên đường dẫn `/forge` và lệnh CLI cũ.
2. **Tương thích dữ liệu cũ**: ánh xạ thẳng `iron → Thiên Mệnh Nhân`, `copper → Đạo Sĩ`, `crystal → Luyện Đan Sư` để không cần migration SQLite.
3. **Ngưỡng giữ sau khi xong (`completed`)**: giữ nguyên hình trên sân `30s` (dựa trên `updatedAt`), quá `30s` tự chạy hiệu ứng tan biến và về `DORMANT`; sau tải lại trang nếu đã quá `30s` thì vào thẳng `DORMANT`.
4. **Trạng thái `interrupted` (khi bấm nút `Dừng`)**: cho chạy hiệu ứng **Tan biến (`DISMISSING`) → `DORMANT`** luôn giống `stopped` (phương án 2A), giữ nguyên chi tiết và nút **Chạy lại** ở Danh sách bot / khung chi tiết cột phải.
5. **Bot có nhiều phiên cùng lúc (vừa `running`/`starting`, vừa `awaiting_approval`/`awaiting_input`)**: giữ bot nguyên hình `ACTIVE` tại trạm/Phân thân và gắn huy hiệu cảnh báo **Chờ duyệt / Chờ trả lời** nổi bật trên thẻ bot thay vì thu vào `SOUL_ORB` giữa lúc phiên khác đang chạy.
6. **Ẩn đốm đỏ cho `misconfigured`**: dùng cùng nút **Ẩn khỏi sân** lưu nhẹ theo chữ ký `configError` hiện tại (tự hiện lại nếu lỗi cấu hình thay đổi), bên cạnh nút **Sửa kết nối** chính.
7. **Bổ sung Danh sách bot ở cột phải**: đưa danh sách bot ngay trên khung chi tiết của `ForgePage` để bot `DORMANT` luôn gọi việc được trong 1 lần bấm.
