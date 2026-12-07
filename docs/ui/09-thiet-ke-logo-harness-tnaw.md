# Thiết kế thay logo T3 bằng linh vật sao biển pixel Harness_tnaw

**Trạng thái** · Đã duyệt thiết kế  
**Quy mô** · Thay đổi nhỏ (Small change)  
**Chủ dự án** · Nam Nguyen (`tnaw04`)  
**Nguồn linh vật** · [pixel-mascot.png](../../assets/harness/pixel-mascot.png) (icon ứng dụng Linux hiện hành trong [harness-linux-brand.ts](../../scripts/lib/harness-linux-brand.ts))

---

## 1. Mục tiêu và lý do

Đồng bộ nhận diện thương hiệu giữa biểu tượng ứng dụng bên ngoài (icon sao biển pixel đeo kính cầm điện thoại trên dock/AppImage Linux) với giao diện bên trong ứng dụng **Harness_tnaw**, loại bỏ logo **T3 / T3 Code** ở các vị trí hiển thị hằng ngày.

## 2. Phạm vi, ngoài phạm vi và điều tối kỵ

- **Trong phạm vi (Goals):**
  - Xuất 2 bản PNG tối ưu dung lượng (giữ nền trong suốt, giữ sắc nét pixel, ~3–6 KB) từ [pixel-mascot.png](../../assets/harness/pixel-mascot.png):
    - `apps/web/src/assets/harness-mascot-64.png` (`64×64`) cho UI đóng gói qua Vite.
    - `apps/web/public/harness-mascot.png` (`128×128`) cho màn hình tải khởi động (`#boot-shell-logo`).
  - Tạo component dùng chung `apps/web/src/components/HarnessBrandIcon.tsx` (`<img>` với `draggable={false}` và `[image-rendering:pixelated]`) và gỡ `apps/web/src/components/T3Wordmark.tsx`.
  - Thay cụm logo **T3 Code** bằng `[★ sao biển] Harness_tnaw` (`Harness` màu chính + `_tnaw` màu dịu) tại:
    1. Góc trên-trái thanh bên ([SidebarChrome.tsx](../../apps/web/src/components/sidebar/SidebarChrome.tsx) — `SidebarBrand`, `SidebarBrandMark`, `SidebarBrandWidthProbe`; cập nhật `aria-label` sang `gt("Harness_tnaw home")` và đồng bộ đủ 11 tệp i18n).
    2. Tiêu đề các trang độc lập ([standalone-page.tsx](../../apps/web/src/components/ui/standalone-page.tsx) — `StandalonePageHeader`, `aria-label="Harness_tnaw"`).
  - Thay icon 16px `<T3Wordmark />` bằng `<HarnessBrandIcon />` trong dòng thời gian chat ([TimelineToolActivityIcon.tsx](../../apps/web/src/components/chat/TimelineToolActivityIcon.tsx), [V2LifecycleRow.tsx](../../apps/web/src/components/chat/V2LifecycleRow.tsx)).
  - Cập nhật `#boot-shell-logo` trong [index.html](../../apps/web/index.html) sang `/harness-mascot.png`, `alt="Harness_tnaw"` kèm `image-rendering: pixelated`.
  - Bổ sung kiểm thử Chromium xác nhận `SidebarChromeHeader` hiển thị link `Harness_tnaw home`, ảnh linh vật sao biển và không còn nhãn `T3`.
- **Ngoài phạm vi (Non-goals):**
  - Giữ nguyên [T3AppIcon.tsx](../../apps/web/src/components/T3AppIcon.tsx) (`SourceControlAppAccessNotice`, `SourceControlAppSignInSettings`) vì đó là hình minh họa ứng dụng GitHub OAuth của T3 Code.
  - Không sửa pipeline xuất bộ icon T3 (`scripts/export-brand-icons.ts`, `apps/web/public/favicon*`, `apple-touch-icon.png`) để tránh phá kiểm thử `apply-web-brand-assets.test.ts`.
  - Không đổi `apps/mobile` hay đổi giá trị định danh nội bộ `"t3-code"` trong union `WorkEntryIconName`.
- **Điều tối kỵ (Anti-goals):**
  - Không nhúng trực tiếp file gốc `915 KB` vào bundle web.
  - Không làm vỡ đo chiều rộng tối thiểu thanh bên (`SidebarBrandWidthProbe` phải đo cùng `SidebarBrandMark` mới và nằm gọn dưới `THREAD_SIDEBAR_MIN_WIDTH = 208px`).
  - Không làm mờ ảnh pixel khi co nhỏ xuống `16×16` – `24×24` hoặc mất tương phản trên `SidebarStageBackdrop` (dev/nightly).

## 3. Ràng buộc kỹ thuật

- Tối ưu ảnh từ [pixel-mascot.png](../../assets/harness/pixel-mascot.png) bằng Pillow giữ nguyên alpha trong suốt và chọn thuật toán lấy mẫu sắc nét (kiểm tra trực quan ở 16px, 20px, 24px, 64px).
- Tuân thủ đầy đủ quy tắc lint (`t3code/no-untranslated-copy`, `knip:check`, React Compiler coverage), định dạng (`vp fmt`) và i18n (`(cd apps/web && vp run i18n:generate)` + cập nhật đủ 11 ngôn ngữ + `vp run i18n:check`).

## 4. Phương án đã cân nhắc

| Phương án                                                                              | Cách triển khai                                                                                                                                           | Đánh đổi                                                                                                                             | Quyết định  |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| **1. Xuất PNG tối ưu (`64×64` + `128×128`) + `HarnessBrandIcon` + chữ `Harness_tnaw`** | Thu gọn chuẩn từ `pixel-mascot.png`, render bằng `image-rendering: pixelated`, thay toàn bộ chỗ dùng `T3Wordmark` trong `apps/web` và `#boot-shell-logo`. | Giữ nguyên màu và tạo hình linh vật sao biển bên ngoài, nhẹ (~3–6 KB), không đụng pipeline `export-brand-icons`. Thêm 2 tệp PNG nhỏ. | **Đã chọn** |
| **2. Dùng nguyên file `915 KB` hoặc vẽ SVG đơn sắc (`currentColor`)**                  | Import trực tiếp file 1254×1254 hoặc chuyển thành SVG 1 màu.                                                                                              | File gốc quá nặng và dễ mờ ở 16–20px; SVG đơn sắc làm mất bộ màu đặc trưng của linh vật sao biển.                                    | Không chọn  |

## 5. Phần dành cho bước triển khai

- Bổ sung script nhỏ hoặc xử lý bằng Pillow (nằm ngoài repo trong thư mục scratch) để tạo `apps/web/src/assets/harness-mascot-64.png` và `apps/web/public/harness-mascot.png`, rồi mở ảnh đối chiếu trực quan trước khi gắn vào UI.
- Sau khi hoàn tất, kiểm tra trực tiếp trên cửa sổ **Harness_tnaw (Electron Desktop)** đang chạy (Vite HMR tự cập nhật ngay) và xác minh đủ test, lint, knip, typecheck và i18n.
