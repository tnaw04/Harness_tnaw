# Thiết kế giao diện Hội Bàn Tròn (Elden Ring) và Chuyển đổi Chủ đề Trực tiếp

**Trạng thái** · Đã duyệt thiết kế  
**Chủ dự án** · Nam Nguyen (`tnaw04`)  
**Tham chiếu** · Bộ thiết kế ý tưởng `Kit.pdf` (trang 4–5, 9–10), [Thiết kế Cổ Tự (Black Myth: Wukong)](./07-thiet-ke-co-tu-wukong.md) và hệ thống phòng pixel hiện có tại `apps/web/src/components/forge/`

---

## 1. Mục tiêu và lý do

Mở rộng màn hình phòng điều phối pixel-art của `Harness_tnaw` từ một bối cảnh duy nhất (**Cổ Tự — Black Myth: Wukong**) sang hệ thống **chuyển đổi chủ đề trực tiếp (Live Sanctuary Theme Switcher)** với chủ đề thứ hai là **Hội Bàn Tròn — Roundtable Hold (Elden Ring)**.

Thay đổi này giải quyết hai nhu cầu thực tế:

1. **Đa dạng hóa không khí làm việc trên cùng một luồng điều phối**: người dùng có thể chuyển tức thì giữa không gian thần thoại phương Đông ấm áp (**Cổ Tự**) và đại sảnh đá Gothic uy nghiêm (**Hội Bàn Tròn**) mà không làm gián đoạn phiên agent đang chạy hay phải khởi động lại ứng dụng.
2. **Nền tảng đăng ký chủ đề gọn, dễ mở rộng**: tách rõ dữ liệu bản đồ, sprite, hiệu ứng và bảng màu vào một registry tĩnh (`SANCTUARY_THEMES`) để sau này nếu bổ sung thêm chủ đề thứ ba chỉ cần thêm một bộ asset và một mục cấu hình mà không phải sửa lại máy trạng thái hay hợp đồng server.

---

## 2. Phạm vi, ngoài phạm vi và điều tối kỵ

### Mục tiêu (Goals)

- Sinh trọn bộ **Elden Ring PixelLab Asset Kit** mới trong hạn mức gói `trial` còn lại (`27/40` lượt; dự toán `9–14` lượt, trần cứng `15` lượt): bản đồ nền 16:9 `roundtable-base-map.png`, 3 spritesheet nhân vật (`elden-knight.png`, `elden-mage.png`, `elden-maiden.png`), hiệu ứng triệu hồi vàng Erdtree `elden-summon-fx.png`, và bộ 3 đốm sáng Grace/Rune `elden-soul-orbs.png`.
- Xây dựng registry chủ đề tĩnh `SANCTUARY_THEMES` cho 2 chủ đề `"wukong"` (**Cổ Tự / Ancient Temple**) và `"elden"` (**Hội Bàn Tròn / Roundtable Hold**), kèm hook `useSanctuaryTheme()` lưu theo thiết bị trong `localStorage` và đồng bộ tức thời trong cùng tab cũng như giữa nhiều cửa sổ.
- Hỗ trợ chuyển đổi chủ đề trực tiếp tại hai điểm vào tự nhiên:
  1. Ô chọn chủ đề nhanh ngay trên thanh tiêu đề của màn hình phòng (`ForgePage`).
  2. Dòng cài đặt **Chủ đề phòng** trong **Cài đặt → Giao diện** (`AppearanceSettingsPanel`), có hỗ trợ tìm kiếm trong `settingsSearch.ts`.
- Đổi đồng bộ toàn bộ bảng màu giao diện phòng qua thuộc tính `[data-sanctuary-theme="elden"]` trên tất cả vùng `.forge-theme` và hộp thoại/ngăn kéo `[data-forge-theme]`, đồng thời loại bỏ mã màu Cổ Tự viết cứng trong inline `style`.
- Cập nhật máy trạng thái `reconcileSummonLayout` trong `forgeSceneState.ts` nhận cấu hình bản đồ theo chủ đề để khi đổi chủ đề trực tiếp: bot đang chạy giữ đúng trạm làm việc (`slotId`) ở tọa độ mới, không bị triệu hồi lại giả, không mất bộ đếm 30 giây `completed` và không mất danh sách lỗi đã ẩn (`dismissedErrorKeys`).
- Cập nhật tên phòng, tên 3 lớp nhân vật (`iron`/`copper`/`crystal`) và mô tả theo chủ đề đang chọn trên mọi bề mặt liên quan (`ForgePage`, `ForgeScene`, `ForgeTeamDialog`, `ForgeAssignDialog`, `SidebarChrome`, `DesktopStartupPageRow`, `_chat.forge.tsx`), đảm bảo song ngữ Tiếng Việt mặc định + English và vượt qua `vp run i18n:check`.
- Giữ tương thích ngược 100% với SQLite, hợp đồng RPC `packages/contracts/src/agentForge.ts`, đường dẫn `/forge` và mặc định `"wukong"` khi chưa có lựa chọn lưu sẵn.

### Ngoài phạm vi (Non-goals)

- Không sinh chủ đề thứ ba (như Bloodborne / Xưởng Cổ) hay trình nhập/tạo chủ đề tùy biến từ người dùng trong đợt này.
- Không lưu lựa chọn chủ đề vào SQLite/server hay thay đổi `packages/contracts` (chủ đề là sở thích giao diện theo từng thiết bị, giống `useDesktopStartupPage`).
- Không tách chủ đề riêng cho từng project — một thiết bị dùng một chủ đề thống nhất cho phòng điều phối.
- Không thay đổi hệ thống theme sáng/tối chung của toàn ứng dụng (`ThemeLibrary` / `useTheme`).
- Không mở đường dẫn `/forge` lên web thuần (`!isElectron`) hay xây màn hình phòng cho `apps/mobile`.
- Không sinh nhạc nền hoặc hiệu ứng âm thanh mới (gói `trial` PixelLab không mở `create_music` và `create_sound_effect`).

### Điều tối kỵ (Anti-goals)

- Không đổi màu hào quang định danh nhà cung cấp AI (`Codex #5CE0C8`, `Claude #F0A35C`, `Antigravity/AGY #B996F7` và bảng hash dự phòng) theo chủ đề — người dùng cần nhận ra ngay agent thuộc nhà cung cấp nào dù ở Cổ Tự hay Hội Bàn Tròn.
- Không kích hoạt lại hiệu ứng `SUMMONING`, không làm mất bot đang chọn hoặc reset bộ đếm thời gian hoàn thành khi người dùng bấm đổi chủ đề.
- Không ghi đè hoặc xóa bộ asset Cổ Tự hiện có (`temple-base-map.png`, `wukong-*.png`, `summon-fx.png`, `soul-orbs.png`).
- Không chạy vòng lặp vẽ liên tục (giữ nguyên kỷ luật tắt timer khi `document.hidden === true` hoặc khi bật `reducedMotion`).
- Không làm gãy các bài kiểm thử hiện có kỳ vọng mặc định là **Cổ Tự / Ancient Temple** khi `localStorage` trống.

---

## 3. Ràng buộc kỹ thuật

- **Ngân sách và quyền PixelLab MCP**: tài khoản gói `trial` hiện còn **27/40 lượt** (`13/40` đã dùng cho Cổ Tự). Chỉ sử dụng nhóm công cụ hợp lệ trên `trial`: `create_image_pixflux` (1 lượt/ảnh), `create_character` (`mode="v3"`, `size=48`, `view="low top-down"`, 2 lượt/nhân vật), `create_image_pixen` (1 lượt/ảnh nhỏ `16×16`), kết hợp ghép/chuẩn hóa spritesheet cục bộ bằng Pillow (0 lượt). Trần ngân sách đợt này là **tối đa 15 lượt** để giữ lại tối thiểu 12 lượt dự phòng.
- **Hợp đồng dữ liệu**: giữ nguyên `spriteId: "iron" | "copper" | "crystal"` trong `packages/contracts/src/agentForge.ts`. Không sửa schema SQLite hay RPC.
- **Cổng desktop (`isElectron`)**: hiện tại tuyến `/forge`, nút thanh bên `SidebarChrome` và `DesktopStartupPageRow` đều chỉ bật trên ứng dụng desktop Electron (`isElectron === true`). Dòng cài đặt chủ đề phòng trong **Cài đặt → Giao diện** và mục tìm kiếm trong `settingsSearch.ts` tuân theo đúng ranh giới này (`desktopOnly: true`).
- **Hiệu năng, tương phản và khả năng tiếp cận**:
  - Giữ lọc pixel `image-rendering: pixelated`.
  - Mọi cặp chữ/nền của bảng màu Hội Bàn Tròn đạt chuẩn tương phản WCAG AA (`>= 4.5:1` cho chữ thường, `>= 3:1` cho viền/biểu tượng tương tác).
  - Ô chọn chủ đề hỗ trợ bàn phím đầy đủ, có `aria-label` rõ ràng và không dùng `shadcn/no-restyle` sai quy ước.
  - Tuân thủ toàn bộ quy tắc lint hiện có (`t3code/no-unreasoned-state-sync`, `t3code/require-disposable-render`, `t3code/no-wall-clock-in-tests`, `t3code/no-real-time-wait-in-tests`, React Compiler coverage).
- **Đa ngôn ngữ**: mọi văn bản hiển thị đi qua `<T>`, `useGT()` hoặc `msg()`, chạy `vp run i18n:generate`, cập nhật bản dịch cho đầy đủ 11 ngôn ngữ và vượt qua `vp run i18n:check`.

---

## 4. Các phương án đã cân nhắc

| Phương án                                                                               | Cách triển khai                                                                                                                                                                             | Đánh đổi                                                                                                                                                                     | Quyết định  |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| **1. Registry tĩnh `SANCTUARY_THEMES` + `localStorage` + CSS `[data-sanctuary-theme]`** | Khai báo 2 chủ đề (`"wukong" \| "elden"`) trong `pixelAssets.ts`, lưu lựa chọn theo thiết bị bằng `useLocalStorage` (giống `useDesktopStartupPage`), ghi đè biến `--color-forge-*` qua CSS. | Không đụng DB/RPC/contract, đổi chủ đề tức thì 0 độ trễ, an toàn khi mất kết nối server, gọn nhẹ và dễ mở rộng chủ đề thứ 3. Nhược điểm nhỏ: không tự đồng bộ sang máy khác. | **Đã chọn** |
| **2. Lưu chủ đề vào `UnifiedSettings` phía server hoặc nạp gói theme động**             | Thêm trường `sanctuaryTheme` vào `packages/contracts/src/settings.ts`, đồng bộ qua WebSocket settings và kiểm tra trên server.                                                              | Đồng bộ được giữa nhiều thiết bị cùng môi trường, nhưng kéo thêm thay đổi contract, validation server và kiểm thử đa gói cho một sở thích hiển thị thuần phía client.        | Không chọn  |

Chủ dự án đã chọn **Phương án 1**.

---

## 5. Thiết kế chi tiết

### 5.1. Lưu trữ trạng thái chủ đề (`useSanctuaryTheme`)

Tạo hook mới tại `apps/web/src/hooks/useSanctuaryTheme.ts` theo đúng mẫu `apps/web/src/hooks/useDesktopStartupPage.ts`:

```ts
export const SANCTUARY_THEME_STORAGE_KEY = "harness:sanctuary-theme";
export const SanctuaryThemeSchema = Schema.Literals(["wukong", "elden"]);
export type SanctuaryThemeId = typeof SanctuaryThemeSchema.Type;
export const DEFAULT_SANCTUARY_THEME: SanctuaryThemeId = "wukong";

export function useSanctuaryTheme() {
  return useLocalStorage(
    SANCTUARY_THEME_STORAGE_KEY,
    DEFAULT_SANCTUARY_THEME,
    SanctuaryThemeSchema,
  );
}
```

- Nhờ `useLocalStorage` dùng `useSyncExternalStore` kèm sự kiện tùy biến `t3code:local_storage_change` và sự kiện `storage` của trình duyệt, khi người dùng đổi chủ đề ở `ForgePage` hoặc ở **Cài đặt → Giao diện**, toàn bộ các thành phần đang gắn (`ForgePage`, `ForgeScene`, `ForgePixelSprite`, `ForgeTeamDialog`, `ForgeAssignDialog`, `ForgeWorkflowPanel`, `SidebarChrome`, `DesktopStartupPageRow`, `_chat.forge.tsx`) cập nhật ngay lập tức trong cùng tab và giữa các cửa sổ.
- Nếu `localStorage` trống, bị chặn quyền hoặc chứa chuỗi không hợp lệ, hook tự rơi về `"wukong"` mà không ném lỗi.

### 5.2. Registry chủ đề và Bộ Asset Kit — Hội Bàn Tròn (Elden Ring)

Toàn bộ asset tĩnh đặt dưới `apps/web/src/components/forge/assets/` và quản lý tập trung qua `pixelAssets.ts`.

#### Cấu trúc Registry trong `pixelAssets.ts`

Mở rộng `pixelAssets.ts` với:

- `SanctuaryMapId = "wukong_ancient_temple" | "elden_roundtable_hold"`
- `SanctuaryThemeDefinition` gồm:
  - `id: SanctuaryThemeId`
  - `mapConfig: TempleMapConfig` (giữ interface `TempleMapConfig` với `mapId: SanctuaryMapId`, `canvasWidth: 384`, `canvasHeight: 216`, `centerShrine`, `workSlots` gồm đúng 6 slot `code_1`, `code_2`, `read_1`, `read_2`, `run_1`, `run_2`)
  - `assets`: `{ baseMap, summonFx, soulOrbs, scroll, statusIcons, sprites: Record<ForgeSpriteId, string> }`
  - `soulOrbAccents: Record<SoulOrbVariant, string>`
  - `canvasPalette`: bộ màu vẽ fallback room, ánh sáng trung tâm (`centerGlowRgb`), hiệu ứng triệu hồi fallback (`summonFxRgb`) và dấu chấm cung bàn giao (`handoffDotPrimary`, `handoffDotSecondary`)
- `SANCTUARY_THEMES: Readonly<Record<SanctuaryThemeId, SanctuaryThemeDefinition>>`
- `getSanctuaryTheme(themeId: SanctuaryThemeId): SanctuaryThemeDefinition`
- Giữ nguyên export `TEMPLE_MAP_CONFIG` và `FORGE_PIXEL_ASSETS` trỏ tới `SANCTUARY_THEMES.wukong` để tương thích ngược với code và test cũ.

#### Bảng ánh xạ Asset & Ngân sách PixelLab MCP (dự toán 9–14 lượt, trần 15 lượt)

| Tệp mới (`apps/web/src/components/forge/assets/`) | Kích thước / bố cục  | Vai trò trong Hội Bàn Tròn                                                                                                                                                                                                                                                                                                     | Cách tạo bằng PixelLab MCP                                                                                   | Dự toán lượt |
| ------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------ |
| `roundtable-base-map.png`                         | `384×216` (`16:9`)   | Đại sảnh đá Gothic, vòm cửa sổ nhọn trên tường bắc, sàn đá phiến xanh-xám, **Bàn Tròn** lớn ở tâm có ngọn lửa vàng **Site of Grace**, 6 khu làm việc thoáng (không vẽ nhân vật, không chữ): trái = 2 góc rèn/đe đá (`code`), trên = 2 góc thư viện & sách ánh lam Glintstone (`read`), phải = 2 bệ vòng rune nghi thức (`run`) | `create_image_pixflux` (1 lượt + dự phòng tối đa 2 lượt chỉnh)                                               | 1–3 lượt     |
| `elden-knight.png`                                | `192×48` (`4×48×48`) | Ánh xạ `spriteId: "iron"` — **Hiệp sĩ / Tarnished Knight** (giáp sắt cổ, áo choàng đỏ sẫm, kiếm/búa rèn)                                                                                                                                                                                                                       | `create_character(mode="v3", size=48, view="low top-down")` + ghép 4 khung ngang bằng Pillow                 | 2 lượt       |
| `elden-mage.png`                                  | `192×48` (`4×48×48`) | Ánh xạ `spriteId: "copper"` — **Pháp sư Glintstone / Glintstone Mage** (áo choàng xanh lam đậm, mũ/trượng phát sáng ngọc lam)                                                                                                                                                                                                  | `create_character(mode="v3", size=48, view="low top-down")` + ghép 4 khung ngang bằng Pillow                 | 2 lượt       |
| `elden-maiden.png`                                | `192×48` (`4×48×48`) | Ánh xạ `spriteId: "crystal"` — **Vu Nữ / Finger Maiden** (áo choàng ngà xám viền đồng, ấn vàng Erdtree)                                                                                                                                                                                                                        | `create_character(mode="v3", size=48, view="low top-down")` + ghép 4 khung ngang bằng Pillow                 | 2 lượt       |
| `elden-summon-fx.png`                             | `240×48` (`5×48×48`) | Chuỗi 5 khung **Golden Summon Sign / Vòng Rune Erdtree** nở sáng rồi tan khi `SUMMONING` / `DISMISSING`                                                                                                                                                                                                                        | `create_image_pixflux` sinh vòng rune gốc trên nền trong suốt + dựng 5 khung chuyển tiếp sắc nét bằng Pillow | 1–2 lượt     |
| `elden-soul-orbs.png`                             | `48×16` (`3×16×16`)  | 3 đốm **Grace / Rune Wisps**: `0 = attention` (vàng Erdtree `#F0C46A`), `1 = waiting` (lam Glintstone `#63B8FF`), `2 = error` (đỏ Scarlet `#E05A52`)                                                                                                                                                                           | `create_image_pixen` sinh mảnh Grace `16×16` + chuẩn hóa 3 biến thể màu bằng Pillow                          | 1–2 lượt     |
| `scroll.png`, `status-icons.png`                  | Dùng chung           | Cuộn bàn giao `32×16` và 8 biểu tượng trạng thái `128×16` trung tính dùng chung cho cả 2 chủ đề                                                                                                                                                                                                                                | Tái sử dụng asset có sẵn                                                                                     | 0 lượt       |

**Tổng dự toán**: `9–14` lượt (trần cứng `15` lượt trên tổng `27` lượt còn lại; giữ lại tối thiểu `12` lượt).

#### Cấu hình tọa độ `ROUNDTABLE_MAP_CONFIG`

- Khởi điểm thiết kế (`ROUNDTABLE_MAP_CONFIG`):
  - `mapId: "elden_roundtable_hold"`
  - `centerShrine`: `{ xPercent: 50, yPercent: 54, orbRadiusXPercent: 14, orbRadiusYPercent: 16 }` (để các đốm `SOUL_ORB` xoay quanh mép Bàn Tròn, không che ngọn lửa Site of Grace ở tâm).
  - `workSlots`: 6 slot giữ đúng ID (`code_1`, `code_2`, `read_1`, `read_2`, `run_1`, `run_2`) và phân bổ đúng `2 code / 2 read / 2 run`, tất cả nằm trong vùng an toàn `12%–88%` và cách tâm bàn tối thiểu `15%`.
- Sau khi sinh `roundtable-base-map.png`, bắt buộc xuất ảnh kiểm tra có kẻ overlay vị trí `centerShrine`, 6 `workSlots` và quỹ đạo `SOUL_ORB` vào thư mục tạm ngoài repo để hiệu chuẩn tọa độ khớp từng pixel với đồ đạc thật trước khi chốt hằng số.

#### Vẽ Canvas theo chủ đề (`renderForgeRoomCanvas`)

- `renderForgeRoomCanvas(ctx, options)` nhận thêm `themeId?: SanctuaryThemeId` (mặc định `"wukong"`).
- Khi ảnh `baseMap` chưa tải xong (`!isImageReady`), hàm fallback vẽ đúng kiến trúc của chủ đề:
  - `"wukong"`: giữ nguyên sân lát đá rêu, 4 cột gỗ đỏ và Miếu Thổ Địa.
  - `"elden"`: nền đá phiến xanh-xám, dãy vòm cửa Gothic tối ở tường trên, Bàn Tròn ở tâm có ngọn lửa vàng **Site of Grace** và 6 bệ đá tại tọa độ `ROUNDTABLE_MAP_CONFIG.workSlots`.
- Ánh sáng trung tâm tại `theme.mapConfig.centerShrine`, hiệu ứng triệu hồi fallback và cung bàn giao (`drawHandoffArc`) đều đọc tọa độ và màu sắc từ `theme.mapConfig` và `theme.canvasPalette`.

### 5.3. Bảng màu CSS & Tách màu viết cứng

#### Di chuyển `--color-forge-*` sang `@theme` và override trong `apps/web/src/index.css`

- Hiện tại các biến `--color-forge-*` (`index.css:290-303`) nằm trong `@theme inline`, khiến Tailwind v4 nhúng cứng mã hex Cổ Tự vào các lớp `.bg-forge-*`, `.text-forge-*`, `.border-forge-*`, `.outline-forge-*` (kể cả dạng có độ mờ như `bg-forge-bg/95`, `border-forge-ember/60`).
- **Bắt buộc** chuyển toàn bộ `--color-forge-*` ra khỏi `@theme inline` sang khối `@theme` (đúng theo mẫu `--font-sans` / `--font-mono` tại `index.css:168-176`) để các lớp tiện ích Tailwind tham chiếu biến CSS lúc chạy.
- Giữ nguyên toàn bộ bảng màu mặc định của `.forge-theme, [data-forge-theme]` cho Cổ Tự (`wukong`), và thêm khối ghi đè cho Hội Bàn Tròn (`elden`):

```css
.forge-theme[data-sanctuary-theme="elden"],
[data-forge-theme][data-sanctuary-theme="elden"] {
  --color-forge-bg: #111419;
  --color-forge-surface: #1b2028;
  --color-forge-surface-raised: #262d38;
  --color-forge-surface-deep: #151920;
  --color-forge-border: #4a5568;
  --color-forge-ink: #ebe7de;
  --color-forge-ink-muted: #c4cad4;
  --color-forge-ink-subtle: #9aa5b5;
  --color-forge-ember: #f0c46a;
  --color-forge-danger: #d64e46;
  --color-forge-danger-ink: #ffb4ae;
}
```

- Các biến màu hào quang provider (`--color-forge-iron: #5ce0c8`, `--color-forge-copper: #f0a35c`, `--color-forge-crystal: #b996f7`) được giữ nguyên để không làm đổi màu định danh Codex / Claude / AGY.
- Kiểm tra tương phản WCAG AA trên nền `#1b2028`:
  - `--color-forge-ink` (`#ebe7de`): `~13.1:1`
  - `--color-forge-ink-muted` (`#c4cad4`): `~9.6:1`
  - `--color-forge-ink-subtle` (`#9aa5b5`): `~6.4:1`
  - `--color-forge-ember` (`#f0c46a`): `~10.1:1` (và chữ `--primary-foreground` `#111419` trên nút vàng đạt `~11.5:1`)
  - `--color-forge-danger-ink` (`#ffb4ae`): `~9.4:1`

#### Danh sách điểm gắn `data-sanctuary-theme` và chuyển inline hex

1. Gắn `data-sanctuary-theme={sanctuaryTheme}` trên mọi gốc vùng phòng và portal:
   - `ForgePage.tsx`: phần tử gốc `.forge-theme` và `<SheetPopup data-forge-theme="">` (ngăn chi tiết ở màn hình hẹp).
   - `ForgeTeamDialog.tsx`, `ForgeAssignDialog.tsx`, `ForgeWorkflowPanel.tsx`: từng `<DialogPopup data-forge-theme="">`.
   - `_chat.forge.tsx`: `<WorkspacePageHeader electron data-forge-theme="" data-sanctuary-theme={sanctuaryTheme} className="bg-forge-surface" />` để thanh tiêu đề Electron phía trên đồng bộ màu nền mặt đá của chủ đề.
2. Thay toàn bộ màu hex Cổ Tự đang viết cứng trong inline `style` sang biến CSS:
   - `ForgePage.tsx`: `ForgeRosterItemButton` (`#E8B85A` → `var(--color-forge-ember)`), `ForgeTeamListRow` (`#272D32` / `#1D2125` / `#E8B85A` / `#485156` → `var(--color-forge-*)`), nút chọn phiên (`#E8B85A` / `#485156` / `#272D32` / `#121417` → `var(--color-forge-*)`).
   - `ForgeScene.tsx`: `TempleCharacterButton` và `TempleSoulOrbButton` (`rgba(39, 45, 50, 0.96)` / `rgba(18, 20, 23, ...)` / `#E8B85A` → `color-mix(in srgb, var(--color-forge-surface-raised) 96%, transparent)`, `color-mix(in srgb, var(--color-forge-bg) 86%, transparent)`, `var(--color-forge-ember)`).
   - Màu nhấn của `TempleSoulOrbButton` đọc từ `getSanctuaryTheme(sanctuaryTheme).soulOrbAccents[variant]`.

### 5.4. Cập nhật máy trạng thái `forgeSceneState.ts` khi đổi chủ đề trực tiếp

Mở rộng `reconcileSummonLayout` trong `apps/web/src/components/forge/forgeSceneState.ts`:

- Thêm tham số tùy chọn `readonly mapConfig?: TempleMapConfig` (mặc định `TEMPLE_MAP_CONFIG`).
- Thêm trường `readonly mapId: SanctuaryMapId` vào `SummonLayoutSnapshot`.
- Thay mảng toàn cục `SPIRAL_GRID_CANDIDATES` bằng hàm `getSpiralGridCandidates(mapConfig)` có bộ nhớ đệm `Map<SanctuaryMapId, readonly ForgeHandoffPoint[]>` để mỗi bản đồ có lưới xoắn ốc `11×6` loại trừ đúng vùng `centerShrine` và 6 `workSlots` của riêng nó.
- Truyền `mapConfig` tường minh qua `isCourtyardTileClear`, `findFreeSpiralTile`, `placeSoulOrbs`, `assignCourtyardPlacements`.

#### Quy tắc giữ ổn định khi đổi chủ đề giữa chừng (`previous.mapId !== mapConfig.mapId`)

1. **Không triệu hồi lại giả**: các bot đang ở `ACTIVE` hoặc `SUMMONING` giữ nguyên `visualState`, `transitionFrame`, `transitionStartedAtMs` và mốc hết hạn 30 giây `completed` (`expiresAtMs`).
2. **Chiếu lại trạm làm việc (`WorkSlot`)**: bot đang giữ `slotId` (ví dụ `code_1`) giữ nguyên `slotId` đó và cập nhật `(xPercent, yPercent)` sang tọa độ `code_1` của `mapConfig` mới.
3. **Chiếu lại phân thân (`Overflow Clone`)**: nếu tọa độ `(xPercent, yPercent)` cũ vẫn trống trên `mapConfig` mới (`isCourtyardTileClear`) thì giữ nguyên; nếu bị đè lên `centerShrine` hoặc `workSlots` của bản đồ mới thì cấp ô xoắn ốc trống gần nhất từ `findFreeSpiralTile(mapConfig, usedClonePoints)` (tất định, không random).
4. **Chiếu lại đốm sáng (`SOUL_ORB`)**: `placeSoulOrbs(count, mapConfig)` tự động phân bố lại các đốm quanh `centerShrine` của bản đồ mới.
5. **Chuyển tiếp `DISMISSING`**: giữ nguyên tiến độ tan biến (`<= 600ms`) ở tọa độ hiện tại cho đến khi hoàn tất về `DORMANT`.

#### Đổi ảnh mượt trong `ForgeScene.tsx`

- `ForgeScene`, `ForgePixelSprite` và `ForgeSoulOrbIcon` nhận prop tùy chọn `sanctuaryTheme?: SanctuaryThemeId` và mặc định đọc từ `useSanctuaryTheme()[0]` để mọi nơi gọi (kể cả `ForgeTeamDialog`, `ForgeAssignDialog` và test cô lập) đều đồng bộ mà không phải truyền prop thủ công khắp cây.
- Trong `ForgeScene.tsx`, đưa `sanctuaryTheme` vào `LayoutTrack` (`inputsChanged`) và vào danh sách phụ thuộc của `useEffect` tải ảnh (`baseMap`, `summonFx`, `scroll`). Khi đổi chủ đề:
  - Gán `Image` mới cho `baseMapImageRef` và `summonFxImageRef` ngay khi đổi `src` (giữ `scrollImageRef` vì dùng chung). Trong vài mili-giây ảnh PNG mới chưa giải mã xong, `isImageReady` trả về `false` nên canvas vẽ fallback đúng kiến trúc và bảng màu của chủ đề mới (tuyệt đối không để ảnh nền Cổ Tự xuất hiện dưới bảng màu Hội Bàn Tròn), sau đó sự kiện `load` kích hoạt vẽ lại PNG sắc nét ngay lập tức.

### 5.5. Giao diện chuyển đổi chủ đề và các bề mặt hiển thị

#### Phác thảo thanh tiêu đề `ForgePage`

```text
+---------------------------------------------------------------------------------------------------+
| [Hội Bàn Tròn] [Dự án: Harness_tnaw v]   [Chủ đề: Hội Bàn Tròn v] [Đội] [Luồng] [Phiên] [Bàn Tròn]|
|                                          [Danh sách đội] [Giảm chuyển động] [Cài đặt]             |
+---------------------------------------------------------------------------------------------------+
```

#### Phác thảo dòng cài đặt trong `Cài đặt → Giao diện` (`AppearanceSettingsPanel`)

```text
Giao diện (Interface)
+---------------------------------------------------------------------------------------------------+
| Trang khởi động          (Tùy chọn trên thiết bị này)                   [ Hội Bàn Tròn        v ] |
| Chọn màn hình mở ra khi khởi động ứng dụng desktop.                                               |
+---------------------------------------------------------------------------------------------------+
| Chủ đề phòng             (Tùy chọn trên thiết bị này)                   [ Hội Bàn Tròn        v ] |
| Chọn bối cảnh pixel cho phòng điều phối bot (Cổ Tự hoặc Hội Bàn Tròn).                            |
+---------------------------------------------------------------------------------------------------+
```

#### Bản đồ nhãn theo chủ đề (`apps/web/src/components/forge/sanctuaryThemeCopy.ts`)

Tạo helper hook `useSanctuaryCopy(themeId: SanctuaryThemeId)` dùng `useGT()` trả về các nhãn chuẩn cho hai chủ đề:

| Khóa ngữ nghĩa                        | `"wukong"` (EN / VI)                                                                                                                       | `"elden"` (EN / VI)                                                                                                                                | Nơi sử dụng                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `themeOptionLabel`                    | `Ancient Temple` / `Cổ Tự`                                                                                                                 | `Roundtable Hold` / `Hội Bàn Tròn`                                                                                                                 | Ô chọn chủ đề trên `ForgePage` và `SanctuaryThemeRow`                                                    |
| `roomTitle`                           | `Ancient Temple` / `Cổ Tự`                                                                                                                 | `Roundtable Hold` / `Hội Bàn Tròn`                                                                                                                 | `<h1>` `ForgePage`, `SidebarChrome`, `DesktopStartupPageRow`, `workspaceAreaProps` tại `_chat.forge.tsx` |
| `roomViewLabel`                       | `Temple` / `Cổ Tự`                                                                                                                         | `Roundtable` / `Bàn Tròn`                                                                                                                          | Nút chuyển chế độ phòng ở thanh tiêu đề và chân trang `ForgePage`                                        |
| `canvasAriaLabel`                     | `Ancient Temple pixel sanctuary scene` / `Khung cảnh pixel Cổ Tự`                                                                          | `Roundtable Hold pixel sanctuary scene` / `Khung cảnh pixel Hội Bàn Tròn`                                                                          | `<canvas aria-label>` trong `ForgeScene`                                                                 |
| `teamDialogTitle`                     | `Temple team` / `Đội Cổ Tự`                                                                                                                | `Roundtable team` / `Đội Hội Bàn Tròn`                                                                                                             | Tiêu đề `ForgeTeamDialog`                                                                                |
| `teamUpdateError`                     | `Could not update the Temple team.` / `Không thể cập nhật đội Cổ Tự.`                                                                      | `Could not update the Roundtable team.` / `Không thể cập nhật đội Hội Bàn Tròn.`                                                                   | Thông báo lỗi trong `ForgeTeamDialog`                                                                    |
| `noProjectHint`                       | `Open a project folder to set up your Ancient Temple team and assign tasks.` / `Mở một thư mục dự án để thiết lập đội Cổ Tự và giao việc.` | `Open a project folder to set up your Roundtable Hold team and assign tasks.` / `Mở một thư mục dự án để thiết lập đội Hội Bàn Tròn và giao việc.` | Trạng thái trống của `ForgeScene`                                                                        |
| `selectBotPrompt`                     | `Select a bot in the temple` / `Chọn một bot trong Cổ Tự`                                                                                  | `Select a bot in the Roundtable Hold` / `Chọn một bot trong Hội Bàn Tròn`                                                                          | Cột chi tiết trống của `ForgePage`                                                                       |
| `dismissErrorLabel`                   | `Dismiss from shrine` / `Ẩn khỏi miếu`                                                                                                     | `Dismiss from Grace` / `Ẩn khỏi Grace`                                                                                                             | Nút ẩn lỗi trên cột chi tiết `ForgePage`                                                                 |
| `muteSoundLabel` / `enableSoundLabel` | `Mute / Enable Ancient Temple sound effects`                                                                                               | `Mute / Enable Roundtable Hold sound effects`                                                                                                      | `aria-label` nút âm thanh trong `ForgePage`                                                              |
| `spriteLabels.iron`                   | `Destined One` / `Thiên Mệnh Nhân`                                                                                                         | `Tarnished Knight` / `Hiệp sĩ`                                                                                                                     | `<select>` chọn sprite trong `ForgeTeamDialog`                                                           |
| `spriteLabels.copper`                 | `Taoist Sage` / `Đạo Sĩ`                                                                                                                   | `Glintstone Mage` / `Pháp sư Glintstone`                                                                                                           | `<select>` chọn sprite trong `ForgeTeamDialog`                                                           |
| `spriteLabels.crystal`                | `Alchemist` / `Luyện Đan Sư`                                                                                                               | `Finger Maiden` / `Vu Nữ`                                                                                                                          | `<select>` chọn sprite trong `ForgeTeamDialog`                                                           |

#### Các điểm chạm trên toàn bộ ứng dụng

1. `apps/web/src/components/forge/ForgePage.tsx`:
   - Thêm `<select data-slot="sanctuary-theme-select" aria-label={gt("Sanctuary theme")}>` trên thanh tiêu đề để chuyển trực tiếp giữa `wukong` và `elden`.
   - Hỗ trợ prop tùy chọn `sanctuaryTheme?: SanctuaryThemeId` và `onSanctuaryThemeChange?: (theme: SanctuaryThemeId) => void`; nếu không truyền thì tự dùng `useSanctuaryTheme()`.
   - Gắn `data-sanctuary-theme={activeTheme}` lên container `.forge-theme` và `SheetPopup`.
2. `apps/web/src/components/settings/SanctuaryThemeRow.tsx` + `AppearanceSettingsPanel.tsx` + `settingsSearch.ts`:
   - Tạo `SanctuaryThemeRow` giống `DesktopStartupPageRow`, gắn `devicePreference`, liên kết `{...searchableSetting("sanctuary-theme")}`.
   - Hiển thị ngay dưới `<DesktopStartupPageRow />` trong khối `{isElectron ? ... : null}` của `AppearanceSettingsPanel`.
   - Thêm mục `"sanctuary-theme"` vào `settingsSearch.ts` với `to: "/settings/appearance"`, `desktopOnly: true` và từ khóa tìm kiếm tiếng Anh/Việt liên quan.
3. `apps/web/src/components/sidebar/SidebarChrome.tsx` & `apps/web/src/components/settings/DesktopStartupPageRow.tsx` & `apps/web/src/routes/_chat.forge.tsx`:
   - Đọc `useSanctuaryTheme()` + `useSanctuaryCopy()` để nhãn phòng đồng bộ tức thời khi người dùng đổi chủ đề.
4. `apps/web/src/components/forge/ForgeTeamDialog.tsx`, `ForgeAssignDialog.tsx`, `ForgeWorkflowPanel.tsx`:
   - Gắn `data-sanctuary-theme={sanctuaryTheme}` trên `<DialogPopup>`.
   - `ForgeTeamDialog` dùng nhãn tiêu đề, thông báo lỗi và 3 tên tạo hình nhân vật theo chủ đề đang chọn; `ForgePixelSprite` tự hiển thị đúng sprite của chủ đề.
5. **Trung tính hóa chuỗi dịch chung tiếng Việt và tài liệu UI**:
   - Sửa chuỗi dịch `"7047310853343ed6"` trong `apps/web/src/i18n/translations/vi.json` (nguồn tiếng Anh trung tính `"All bots are resting. Select a bot from the roster to summon them."`) bỏ cụm `"tại Cổ Tự"` thành `"Mọi bot đang nghỉ — chọn một bot ở Danh sách bot để triệu hồi."` để không lọt chữ Cổ Tự sang Hội Bàn Tròn.
   - Cập nhật `docs/ui/README.md` và `docs/ui/03-do-hoa-pixel.md` bổ sung liên kết và tóm tắt chủ đề Hội Bàn Tròn + cơ chế chuyển chủ đề.

---

## 6. Chiến lược kiểm thử và xác minh

1. **Kiểm thử đơn vị (`pixelAssets.test.ts`, `forgeSceneState.test.ts`)**:
   - Xác minh `SANCTUARY_THEMES` chứa đủ `"wukong"` và `"elden"` với đủ 6 asset, 3 sprite (`iron`, `copper`, `crystal`), 6 `workSlots` (`2 code`, `2 read`, `2 run`) nằm trong biên an toàn `10%–90%` và không đè lên `centerShrine`.
   - Xác minh `renderForgeRoomCanvas` chạy sạch ở cả 2 chủ đề khi ảnh chưa tải (fallback) lẫn khi ảnh đã tải kèm hiệu ứng triệu hồi và cung bàn giao.
   - Xác minh `reconcileSummonLayout` khi đổi `mapConfig` từ `TEMPLE_MAP_CONFIG` sang `ROUNDTABLE_MAP_CONFIG`: giữ nguyên `slotId` và trạng thái `ACTIVE`/`SUMMONING` (không triệu hồi lại), giữ nguyên mốc 30 giây `completed`, chiếu lại `SOUL_ORB` quanh `Site of Grace`, và chiếu lại `Overflow Clone` nếu tọa độ cũ đè lên trạm/tâm của bản đồ mới.
2. **Kiểm thử trình duyệt thực tế (`*.browser.test.tsx`)**:
   - `ForgeScene.browser.test.tsx`: chọn `"elden"` trên thanh tiêu đề `ForgePage` cập nhật ngay `[data-sanctuary-theme="elden"]`, tiêu đề `Roundtable Hold`, `aria-label` canvas, đường dẫn ảnh nhân vật `elden-*` và `elden-soul-orbs`, đồng thời giữ nguyên bot đang chọn và `dismissedErrorKeys`; tải lại/remount khôi phục đúng chủ đề đã chọn.
   - `SanctuaryThemeRow.browser.test.tsx`: kiểm tra mặc định `Ancient Temple`, đổi sang `Roundtable Hold`, khôi phục sau remount và đồng bộ ngay tùy chọn của `DesktopStartupPageRow` trong cùng tab; kiểm tra fallback về `wukong` khi `localStorage` chứa giá trị hỏng.
   - `ForgeTeamDialog.browser.test.tsx`: khi chủ đề đang là `"elden"`, hộp thoại mang `data-sanctuary-theme="elden"`, hiển thị `Roundtable team` và 3 tùy chọn `Tarnished Knight`, `Glintstone Mage`, `Finger Maiden`.
3. **Kiểm tra đa ngôn ngữ và kiểm tra thay đổi**:
   - Chạy `vp run i18n:generate`, cập nhật bản dịch cho toàn bộ 11 tệp ngôn ngữ và xác minh `vp run i18n:check` PASS.
   - Chạy `vp run check:changed <base-commit>` trước khi hoàn tất.

---

## 7. Các quyết định mặc định đề xuất cho chủ dự án rà soát

Những điểm dưới đây là lựa chọn mặc định theo kiến trúc hiện tại của repo — chủ dự án có thể chỉnh lại trước khi duyệt:

1. **Phạm vi lưu chủ đề**: lưu một lựa chọn duy nhất theo thiết bị trong `localStorage` (`"harness:sanctuary-theme"`), mặc định là `"wukong"` (**Cổ Tự**), không tách chủ đề riêng theo từng project.
2. **Vị trí đổi chủ đề**: đặt ở **cả hai nơi** — ô chọn nhanh trên thanh tiêu đề `ForgePage` và dòng **Chủ đề phòng** trong **Cài đặt → Giao diện** (giới hạn `isElectron` giống `DesktopStartupPageRow` vì tuyến `/forge` hiện chỉ bật trên ứng dụng desktop).
3. **Giữ màu hào quang provider**: giữ nguyên màu hào quang theo nhà cung cấp (`Codex #5CE0C8`, `Claude #F0A35C`, `AGY #B996F7`) khi chuyển sang Hội Bàn Tròn để giữ khả năng phân biệt nhanh CLI/nhà cung cấp.
4. **Tái sử dụng asset trung tính**: dùng chung `scroll.png` và `status-icons.png` cho cả 2 chủ đề để giữ ngân sách sinh ảnh PixelLab trong mức `9–14` lượt (trần `15/27` lượt còn lại).
5. **Đồng bộ tên phòng trên toàn UI desktop**: khi chọn Hội Bàn Tròn, nhãn nút thanh bên (`SidebarChrome`) và tùy chọn trang khởi động (`DesktopStartupPageRow`) tự đổi sang **Hội Bàn Tròn / Roundtable Hold**; giữ nguyên đường dẫn `/forge` và tên lệnh CLI `harness forge`.

---

## 8. Phần để lại cho bước lập kế hoạch và triển khai

- Câu lệnh prompt chi tiết gửi tới PixelLab MCP cho từng asset Elden Ring và quy trình cắt/ghép spritesheet cục bộ bằng Pillow trong thư mục tạm ngoài repo.
- Ảnh kiểm tra overlay lưới tọa độ và con số phần trăm chính xác của `ROUNDTABLE_MAP_CONFIG` sau khi sinh xong `roundtable-base-map.png`.
- Thứ tự chia nhỏ các tác vụ triển khai TDD, tiêu chí rà soát từng tác vụ và thứ tự commit/push tuần tự trong kế hoạch triển khai (`writing-plans`).
