# PokéMeow Auto Bot

Auto spawn, fish và catch Pokémon trong PokéMeow Discord bot trên **Electron**. Hỗ trợ **đa tài khoản** với giao diện GUI.

## Yêu cầu

- Node.js 18+
- Electron (tự cài qua npm)

## Cài đặt

```bash
npm install
```

Cấu hình `.env`:
```env
POKEMEOW_WEBHOOK=https://discord.com/api/webhooks/...
TELEGRAM_BOT_TOKEN=...
TELEGRAM_CHAT_ID=...
TOKEN_SECRET=your-secret-key    # (tùy chọn) nếu không set sẽ dùng secret mặc định
```

Cấu hình tài khoản trong `profiles.Development.json` (dev) hoặc `profiles.json` (production), hoặc thêm/sửa/xoá trực tiếp trên GUI:
```json
[
    { "id": 1, "name": "acc1", "discordUserId": "123456789" },
    { "id": 2, "name": "acc2", "discordUserId": "987654321" }
]
```

`discordUserId` dùng để tag trong webhook khi bắt được rare/shiny hoặc gặp captcha.

## Sử dụng (Development)

```bash
npm start
```

Chạy trực tiếp với Electron, **không cần token**. Mỗi profile hiển thị trong một webview riêng trên grid. Đăng nhập Discord thủ công từng webview. Bật/tắt auto spawn/fish bằng toggle trong sidebar.

## Build & Production

### Build app

```bash
npm run build
```

Output trong `release/win-unpacked/`. Copy cả thư mục này đi đâu cũng chạy được.

**Lưu ý:** Ở bản production, dữ liệu profiles được lưu trong thư mục `%APPDATA%/PokeMeow Bot/profiles.json` (Windows), không lưu trong thư mục app.

### Token

Khi chạy bản production (app đã build), **bắt buộc phải nhập token** để xác thực.

**Tạo token:**

```bash
npm run gen-token           # Mặc định 24 giờ
npm run gen-token -- 48     # 48 giờ
npm run gen-token -- 1      # 1 giờ
```

Token được ký bằng HMAC-SHA256, có thời hạn. Khi hết hạn phải tạo token mới.

## Tính năng

- **Đa tài khoản**: Grid webview, mỗi acc một cửa sổ Discord riêng
- **Giao diện GUI**: Sidebar điều khiển, real-time status + logs
- **Captcha popup**: Tự động focus cửa sổ + popup Windows, tự resume sau khi giải
- **Webhook / Telegram**: Thông báo captcha, rare, shiny (tag theo profile)
- **Chống phát hiện**: Delay gõ phím Gaussian, scroll ngẫu nhiên, nghỉ giải lao
- **Lock screen**: Tự động tắt auto mode khi màn hình bị khóa, restore khi mở khóa
- **Token auth**: Yêu cầu token khi chạy production, bỏ qua khi dev
- **Quản lý profile**: Thêm/sửa/xoá tài khoản trực tiếp trên GUI, lưu vào `profiles.Development.json` (dev) / `profiles.json` (production)

## Chi tiết kỹ thuật

### Spawn
1. Gửi lệnh `;pokemon`, dùng DOM query lấy embed cuối
2. Lấy tên + độ hiếm, chọn ball theo hierarchy

### Ball theo độ hiếm
| Độ hiếm | Ball tối đa |
|---------|-------------|
| common / uncommon | pokeball |
| rare | greatball |
| super rare | ultraball |
| ultra rare / legendary / shiny | masterball |

### Fishing
1. Gửi `;fish`, chờ embed, click nút cần câu
2. Pokémon xuất hiện → bắt bằng pokeball

### Token
- Dùng `crypto.createHmac('sha256')` để ký payload JSON chứa timestamp hết hạn
- Token format: `base64url(payload).base64url(signature)`
- Secret mặc định: `PokeMeowBot-Default-Secret-2026!@#$%^`, có thể ghi đè bằng biến `TOKEN_SECRET` trong `.env`

## Cấu trúc project

```
├── .env
├── package.json
├── profiles.json              # Danh sách tài khoản (production)
├── profiles.Development.json  # Danh sách tài khoản (development)
├── build/
│   └── icon.ico               # App icon (tự gen từ icon.js khi build)
├── tools/
│   ├── generate-token.js      # CLI tạo token
│   └── generate-icon.js       # Tạo icon.ico từ getIcon() (chạy tự động khi build)
├── src/
│   ├── main/
│   │   ├── main.js            # Electron main process (entry)
│   │   ├── bot.js             # BotInstance class
│   │   ├── config.js          # Cấu hình
│   │   ├── token.js           # Token validation
│   │   ├── notifier.js        # Popup + webhook + Telegram
│   │   ├── stats.js           # Thống kê theo profile
│   │   └── human-behavior.js  # Hành vi giống người
│   └── renderer/
│       ├── index.html
│       ├── login.html         # Giao diện nhập token (production)
│       ├── renderer.js        # GUI logic
│       └── preload.js         # Electron context bridge
├── release/                   # Build output (gitignored)
├── pokemeow_user_data/        # Session Chrome (1 thư mục / profile)
├── pokemeow_<tên>.log         # Log riêng từng profile
└── pokemeow_stats_<tên>.json  # Stats riêng từng profile
```
