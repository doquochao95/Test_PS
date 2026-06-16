# PokéMeow Auto Bot

Auto spawn, fish và catch Pokémon trong PokéMeow Discord bot bằng Playwright. Hỗ trợ **đa tài khoản** (multi-profile).

## Yêu cầu

- Node.js 18+
- Chrome browser
- Playwright

## Cài đặt

```bash
npm install
npx playwright install chromium
```

Cấu hình `.env`:
```env
POKEMEOW_WEBHOOK=https://discord.com/api/webhooks/...
TELEGRAM_BOT_TOKEN=...
TELEGRAM_CHAT_ID=...
```

## Sử dụng

### 1 tài khoản

```bash
npm start
```

Lần đầu chạy sẽ mở Chrome, đăng nhập Discord thủ công. Dữ liệu session được lưu để lần sau tự động đăng nhập.

### Nhiều tài khoản (đa tiến trình)

1. Sửa file `profiles.json` (mỗi profile cần `id` duy nhất, `name`, và `discordUserId`):
```json
[
    { "id": 1, "name": "acc1", "discordUserId": "123456789" },
    { "id": 2, "name": "acc2", "discordUserId": "987654321" }
]
```

2. Chạy manager:
```bash
npm run manager
```

Manager sẽ hiện danh sách profile và hỏi bạn muốn start profile nào:
```
[MANAGER] 2 profile(s) available:

  [1] acc1
  [2] acc2

Start which profiles? (IDs or names, comma-separated, "all", or Enter to skip):
```
Nhập `all` để start hết, `1,2` hoặc `acc1,acc2` để chọn, hoặc Enter để bỏ qua.

Mỗi acc có session riêng trong `pokemeow_user_data/<tên>/`.

## Lệnh điều khiển

### Khi chạy đơn (index.js)

| Lệnh | Chức năng |
|------|-----------|
| `s` | Bật/tắt auto spawn |
| `f` | Bật/tắt auto fish |
| `c` | Thoát break sớm |
| `i` | Xem trạng thái + thống kê |
| `e` | Thoát |

### Khi chạy manager (manager.js)

| Lệnh | Chức năng |
|------|-----------|
| `l` / `list` | List profiles (trạng thái + ID) |
| `s` / `s <id\|name>` | Toggle spawn (1 profile hoặc all nếu không có arg) |
| `f` / `f <id\|name>` | Toggle fish (1 profile hoặc all nếu không có arg) |
| `c` / `c <id\|name>` | Thoát break sớm (1 profile hoặc all nếu không có arg) |
| `i <id\|name>` | Info profile |
| `start all` | Start tất cả profiles |
| `start <id\|name,...>` | Start profile(s) theo ID hoặc tên, comma-separated |
| `stop <id\|name>` | Stop profile |
| `restart <id\|name>` | Restart profile |
| `e` / `exit` | Stop all |
| `h` / `help` | Help |

## Spawn

1. Gửi lệnh spawn (mặc định `;pokemon`)
2. Dùng DOM query để lấy message cuối
3. Tìm embed, lấy tên Pokémon từ `<strong>` trong description
4. Lấy độ hiếm từ footer
5. Chọn ball theo độ hiếm và click

### Ball theo độ hiếm

| Độ hiếm | Ball tối đa | Thử lần lượt |
|---------|-------------|-------------|
| common / uncommon | pokeball | pokeball |
| rare | greatball | greatball → pokeball |
| super rare | ultraball | ultraball → greatball → pokeball |
| ultra rare / legendary / shiny | masterball | masterball → premierball → ultraball → greatball → pokeball |

## Fishing

1. Gửi lệnh fish (mặc định `;fish`)
2. Chờ embed phản hồi từ PokéMeow
3. Có nút cần câu → tự động click (cá cắn câu)
4. Chờ Pokémon xuất hiện → bắt bằng pokeball
5. Không có nút → không có cá

## Captcha

Khi gặp captcha, tự động tắt spawn/fish. Popup Windows thông báo kèm tên acc, tự động focus đúng cửa sổ Chrome. Sau khi giải captcha xong, tự động resume.

## Cấu trúc project

```
├── index.js              # Orchestrator chính
├── manager.js            # Quản lý đa tiến trình
├── config.js             # Cấu hình, helpers
├── stats.js              # Thống kê (riêng theo profile)
├── human-behavior.js     # Hành vi giống người + log file
├── page-helper.js        # DOM operations cho Discord
├── notifier.js           # Popup Windows + webhook Discord + Telegram
├── profiles.json         # Danh sách tài khoản
├── pokemeow_user_data/   # Session Chrome (1 thư mục / profile)
├── pokemeow_<tên>.log    # Log riêng từng profile
└── pokemeow_stats_<tên>.json  # Stats riêng từng profile
```

## Tính năng

- **Đa tài khoản**: Fork tiến trình riêng cho mỗi acc, không xung đột session
- **Log riêng**: Mỗi acc ghi file log riêng, prefix `[tên]` trong console
- **Captcha popup**: Hiện popup + focus đúng cửa sổ Chrome của acc bị captcha
- **Webhook / Telegram**: Thông báo captcha, rare, shiny
- **Chống phát hiện**: Delay gõ phím Gaussian, jitter chuột, scroll ngẫu nhiên, nghỉ giải lao
- **Graceful shutdown**: Ctrl+C lưu stats trước khi thoát
