# PokéMeow Auto Bot

Auto spawn và catch Pokémon trong PokéMeow Discord bot bằng Playwright.

## Yêu cầu

- Node.js 18+
- Chrome browser
- Playwright

## Cài đặt

```bash
npm install
npx playwright install chromium
```

## Sử dụng

```bash
npm start
```

Lần đầu chạy sẽ mở Chrome, đăng nhập Discord thủ công. Dữ liệu session được lưu trong `pokemeow_user_data/` để lần sau tự động đăng nhập.

## Lệnh điều khiển

| Lệnh | Chức năng |
|------|-----------|
| `s` | Bật/tắt auto spawn (`;p`) |
| `a` | Bật/tắt auto catch |
| `f` | Bật/tắt auto fish (`;f`) |
| `p` | Tạm dừng tất cả chế độ (lưu trạng thái hiện tại) |
| `c` | Tiếp tục sau pause, hoặc bỏ qua giờ nghỉ |
| `i` | Xem trạng thái + thống kê |
| `e` | Thoát |

## Spawn (`;p`)

1. Gửi lệnh `;p` để spawn Pokémon
2. Dùng `[role="article"]` để lấy message cuối
3. Tìm embed trong message, lấy tên Pokémon từ `<strong>` cuối trong description
4. Lấy độ hiếm từ footer
5. Chọn ball theo độ hiếm và click

### Ball theo độ hiếm

| Độ hiếm | Ball tối đa | Thử lần lượt |
|---------|-------------|-------------|
| common / uncommon | pokeball | pokeball |
| rare | greatball | greatball → pokeball |
| super rare | ultraball | ultraball → greatball → pokeball |
| ultra rare / legendary | masterball | masterball → premierball → ultraball → greatball → pokeball |

## Fishing (`;f`)

1. Gửi lệnh `;f` để câu cá
2. Chờ embed phản hồi từ PokéMeow
3. Nếu có nút cần câu → tự động click (cá cắn câu)
4. Chờ Pokémon xuất hiện → bắt bằng **pokeball** (mặc định)
5. Nếu không có nút cần câu → không có cá cắn câu

### Luân phiên Spawn & Fish

Khi cả `spawn` và `fish` đều bật, tool tự động luân phiên giữa `;p` và `;f` sau mỗi chu kỳ.

## Captcha

Khi gặp captcha, tất cả auto mode tự tắt và hiển thị popup cảnh báo trên Windows. Popup **không block** luồng chính, nếu bạn nhập captcha trên điện thoại, bot tự động phát hiện tin nhắn "Thank you, you may continue playing!" và bật lại spawn/catch mà không cần bấm OK popup.

Nếu captcha sai, bot chờ 15 phút rồi tự động resume.

## Cấu trúc project

```
├── index.js              # Orchestrator chính
├── config.js             # Hằng số, cấu hình, helpers
├── stats.js              # Thống kê bắt Pokémon
├── human-behavior.js     # Hành vi giống người + log file
├── page-helper.js        # DOM operations cho Discord
├── notifier.js           # Popup Windows + webhook Discord
├── pokemeow_user_data/   # Session Chrome (tự động tạo)
└── pokemeow_stats.json   # Thống kê persisted (tự động tạo)
```

## Tính năng nâng cao

- **Log file**: Mọi hoạt động được ghi vào `pokemeow.log`
- **Thống kê**: Catch rate, số lượng theo rarity, lưu giữa các session
- **Webhook**: Đặt biến môi trường `POKEMEOW_WEBHOOK` để nhận thông báo khi có rare/captcha
- **Chống phát hiện**: Delay gõ phím theo phân phối Gaussian, di chuột jitter, scroll ngẫu nhiên
- **Graceful shutdown**: Ctrl+C để lưu stats trước khi thoát
- **Multi-account**: Dùng biến môi trường `ACC_ID` để chạy nhiều tài khoản (VD: `$env:ACC_ID=2; node index.js`)
- **Telegram**: Đặt `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` để nhận thông báo qua Telegram
- **Session break**: Bot tự động nghỉ giải lao sau 10-30 phút, có thể bỏ qua bằng lệnh `c`

## Màu sắc thông báo

Console log và Discord webhook dùng chung bảng màu theo độ hiếm:

| Độ hiếm | Console | Discord Embed |
|---------|---------|---------------|
| Legendary | Tím | `#A007F8` |
| Shiny | Hồng | `#FF99CC` |
| Super Rare | Vàng | `#F8F407` |
| Rare | Cam | `#FB8A08` |
| Uncommon | Xanh dương | `#13B5E7` |
| Common | Xanh đậm | `#0855FB` |

## Biến môi trường

Có thể đặt trong file `.env` hoặc dùng trực tiếp:

```env
ACC_ID=1
POKEMEOW_WEBHOOK=https://discord.com/api/webhooks/...
DISCORD_USER_ID=123456789
TELEGRAM_BOT_TOKEN=...
TELEGRAM_CHAT_ID=...
SPAWN_COOLDOWN=10000
FISH_COOLDOWN=25000
```
