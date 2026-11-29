# Dùng Harness_tnaw trên Linux

Harness_tnaw là bản phát triển độc lập dựa trên T3 Code 0.1.11. Hướng dẫn này dùng Linux x86_64 và lưu dữ liệu Harness_tnaw trong một thư mục riêng. Giữ lại thư mục đó để mở lại các cuộc trò chuyện sau khi tắt ứng dụng.

## Mở bản AppImage

Đổi đường dẫn dưới đây thành đường dẫn tới AppImage của Harness_tnaw. Các biến môi trường giữ dữ liệu thử nghiệm riêng với T3 Code, tắt gửi telemetry và tắt tự động cập nhật cho lần chạy này.

```bash
app=./Harness_tnaw-x86_64.AppImage
chmod +x "$app"
T3CODE_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/harness-tnaw" \
  T3CODE_TELEMETRY_ENABLED=false T3CODE_DISABLE_AUTO_UPDATE=true \
  "$app"
```

Nếu hệ thống không mount được AppImage bằng FUSE, thêm `APPIMAGE_EXTRACT_AND_RUN=1` vào trước lệnh chạy. Dữ liệu ứng dụng nằm trong thư mục con `userdata` của `T3CODE_HOME`.

## Chạy từ mã nguồn

Tại thư mục gốc repo, dùng Node **26.13.1** và pnpm **12.14.0** theo `package.json`. Vite+ cung cấp lệnh `vp` cho workspace. Xem [runbook phát triển](../operations/development.md#first-checkout) để cài Vite+ và [các gói hệ thống cần cho Linux](../operations/development.md#linux-appimage-prerequisites).

```bash
node --version
pnpm --version
pnpm --filter @t3tools/desktop... --filter @t3tools/web... \
  --filter t3... --filter @t3tools/scripts... --filter @t3tools/monorepo \
  install --frozen-lockfile --reporter=append-only
vp run dev --home-dir "$PWD/.t3/harness-linux" --no-seed
```

Lệnh cài chọn desktop, web, server và bộ script hỗ trợ cùng các dependency của chúng. Phạm vi này dành cho bản Linux và tránh bước cài RaTeX của app mobile.

Mở URL ghép nối được in trong terminal. URL này chứa mã đăng nhập của phiên dev. Để phát triển trên Electron, thay `dev` bằng `dev:desktop`. Để tạo AppImage x86_64 sau khi đã cài đủ các gói hệ thống, chạy `vp run dist:desktop:linux` và xem thư mục `release/`.

## Kết nối Codex, Claude và Antigravity CLI

1. Cài hai CLI trên máy chạy environment server. Kiểm tra chúng có trong `PATH` bằng `command -v codex claude`. Dùng `codex login` và `claude auth login` nếu CLI tương ứng chưa đăng nhập.
2. Vào **Cài đặt → Nhà cung cấp** (**Settings → Providers**) và kiểm tra cả hai nhà cung cấp. Với Codex, chọn cấu hình thủ công nếu muốn dùng đăng nhập CLI đã có. Nếu ứng dụng được mở từ menu Linux và không tìm thấy CLI, cung cấp đường dẫn tuyệt đối tới CLI trong cấu hình nhà cung cấp. [Codex](./providers-codex.md#use-an-existing-codex-login) · [Claude](./providers-claude.md)
3. Trong **Cài đặt**, dùng mục **Ngôn ngữ** để chuyển giữa **Tiếng Việt** và **English**. Nội dung tin nhắn của các agent giữ nguyên khi đổi ngôn ngữ.

### Dùng lệnh `agy` đã cài

Chạy `command -v agy` và `agy --version` trên máy chạy server. Harness cần bản 1.5 trở lên và gọi `agy acp` để mở phiên do ứng dụng quản lý. [Giao thức ACP của Google](https://antigravity.google/docs/cli/acp/)

1. Mở **Cài đặt → Nhà cung cấp** (**Settings → Providers**), chọn môi trường chứa dự án và bật **Antigravity**.
2. Trong cấu hình của Antigravity, đặt **Binary path** thành đường dẫn tuyệt đối từ `command -v agy`. Ví dụ trên Linux, lệnh có thể nằm tại `~/.local/bin/agy`. Điền đường dẫn đầy đủ với tên thư mục người dùng đã được mở rộng.
3. Chọn **Sign in** trong thẻ Antigravity và hoàn tất đăng nhập Google cho instance này. Harness dùng hồ sơ riêng của mỗi instance. Đợi nhà cung cấp tải được model trước khi mở thread.
4. Tạo thread, chọn model dưới **Antigravity**, rồi gửi yêu cầu. Anh có thể đọc output và diff, phản hồi yêu cầu quyền, dừng lượt đang chạy và mở lại thread từ ứng dụng.
5. Để phối hợp với Codex hoặc Claude, yêu cầu agent cha dùng `orchestrator_capabilities` và giao một việc qua `delegate_task` với `target.driverKind: "antigravity"`. Dùng mục tiêu rõ ràng và chọn chung checkout nếu chỉ đọc. [Thiết lập Antigravity](./providers-antigravity.md#use-a-manual-installation) · [Luồng giao việc](../internals/dieu-phoi-agent.md)

## Kiểm tra trên một repo Git mới

Tạo thư mục thử nghiệm rồi chọn nó bằng thao tác thêm dự án trong Harness_tnaw.

```bash
project_dir=$(mktemp -d /tmp/harness-demo.XXXXXX)
git -C "$project_dir" init
printf '# Harness demo\n' > "$project_dir/README.md"
git -C "$project_dir" add README.md
git -C "$project_dir" -c user.name='Harness Demo' -c user.email='demo@example.invalid' \
  commit -m 'Tạo dự án thử nghiệm'
printf '%s\n' "$project_dir"
```

Tạo một thread với Claude trong dự án. Yêu cầu Claude giao việc đọc `README.md` cho Codex, theo dõi kết quả rồi tóm tắt lại. Để kiểm tra một lượt hỏi lại, yêu cầu Codex hỏi Claude về ngôn ngữ của phần tóm tắt trước khi trả kết quả. Mở lại thread sau khi tải lại giao diện và kiểm tra lịch sử công việc, câu hỏi và kết quả. Các bước dùng provider thật cần phiên đăng nhập hoạt động trên máy đang chạy môi trường.

Để thử luồng dự án và thread trên web dev mà không gửi prompt ra dịch vụ model, chọn **Replay (dev)** rồi gửi một tin nhắn. Provider này phát lại bản ghi ACP có sẵn trong repo. Bản chạy desktop đã đóng gói dùng các provider được cấu hình trong ứng dụng. [Replay provider trong runbook](../operations/development.md#replay-provider)
