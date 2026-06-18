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
```

Cấu hình tài khoản trong `profiles.json`:
```json
[
    { "id": 1, "name": "acc1", "discordUserId": "123456789" },
    { "id": 2, "name": "acc2", "discordUserId": "987654321" }
]
```

`discordUserId` dùng để tag trong webhook khi bắt được rare/shiny hoặc gặp captcha.

## Sử dụng

```bash
npm start
```

Mỗi profile hiển thị trong một webview riêng trên grid. Đăng nhập Discord thủ công từng webview. Bật/tắt auto spawn/fish bằng toggle trong sidebar.

## Tính năng

- **Đa tài khoản**: Grid webview, mỗi acc một cửa sổ Discord riêng
- **Giao diện GUI**: Sidebar điều khiển, real-time status + logs
- **Captcha popup**: Tự động focus cửa sổ + popup Windows, tự resume sau khi giải
- **Webhook / Telegram**: Thông báo captcha, rare, shiny (tag theo profile)
- **Chống phát hiện**: Delay gõ phím Gaussian, scroll ngẫu nhiên, nghỉ giải lao
- **Lock screen**: Tự động tắt auto mode khi màn hình bị khóa, restore khi mở khóa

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

## Cấu trúc project

```
├── .env
├── package.json
├── profiles.json              # Danh sách tài khoản
├── src/
│   ├── main/
│   │   ├── main.js            # Electron main process (entry)
│   │   ├── bot.js             # BotInstance class
│   │   ├── config.js          # Cấu hình
│   │   ├── notifier.js        # Popup + webhook + Telegram
│   │   ├── stats.js           # Thống kê theo profile
│   │   └── human-behavior.js  # Hành vi giống người
│   └── renderer/
│       ├── index.html
│       ├── renderer.js        # GUI logic
│       └── preload.js         # Electron context bridge
├── pokemeow_user_data/        # Session Chrome (1 thư mục / profile)
├── pokemeow_<tên>.log         # Log riêng từng profile
└── pokemeow_stats_<tên>.json  # Stats riêng từng profile
```
