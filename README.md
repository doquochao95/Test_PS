# Poke Auto Bot

Auto spawn, fish và catch Pokémon trong Poke Discord bot trên **Electron**. Hỗ trợ **đa tài khoản** với giao diện GUI.

## Yêu cầu

- Node.js 18+
- npm

## Cài đặt

```bash
npm install
```

## Sử dụng

### Development

```bash
npm start
```

Chạy trực tiếp với Electron, **không cần token**. Mỗi profile hiển thị trong một webview riêng trên grid. Đăng nhập Discord thủ công từng webview.

### Production

Xem hướng dẫn chi tiết tại [PRODUCTION.md](PRODUCTION.md).

## Cấu hình

### Profiles

Thêm/sửa/xoá tài khoản trực tiếp trên GUI (nút **+ Profile**). Dữ liệu lưu vào `profiles.Development.json` (dev) hoặc `profiles.json` (production).

```json
[
    { "id": 1, "name": "acc1", "discordUserId": "123456789" },
    { "id": 2, "name": "acc2", "discordUserId": "987654321" }
]
```

`discordUserId` dùng để tag trong webhook khi bắt được rare/shiny hoặc gặp captcha.

### Settings

Mở Settings (nút ⚙) để cấu hình. Lưu vào `settings.Development.json` (dev) hoặc `settings.json` (production).

#### Cơ bản

| Nhóm | Biến | Mô tả | Mặc định |
|------|------|-------|----------|
| **Discord** | `webhookUrl` | Webhook URL (để trống nếu không dùng) | `""` |
| | `discordNotify` | Bật/tắt thông báo Discord | `true` |
| **Telegram** | `telegramBotToken` | Bot token Telegram | `""` |
| | `telegramChatId` | Chat ID Telegram | `""` |
| | `telegramNotify` | Bật/tắt thông báo Telegram | `true` |
| **Cooldown** | `spawnCooldown` | Cooldown giữa các lần spawn (ms) | `10000` |
| | `fishCooldown` | Cooldown giữa các lần fish (ms) | `25000` |
| **Lock Screen** | `lockScreenEnabled` | Tự động tắt bot khi khoá màn hình | `true` |
| **Auto Break** | `autoBreak` | Tự động nghỉ giải lao ngẫu nhiên | `true` |

#### Nâng cao

| Nhóm | Biến | Mô tả | Mặc định |
|------|------|-------|----------|
| **Human Behavior** | `typoChance` | Xác suất gõ sai ký tự (0-1) | `0.04` |
| | `skipCycleChance` | Xác suất bỏ qua 1 cycle spawn/fish (0-1) | `0.12` |
| | `naturalPauseChance` | Xác suất dừng tự nhiên giữa các thao tác (0-1) | `0.25` |
| | `naturalPauseMin` | Thời gian dừng tối thiểu (ms) | `2000` |
| | `naturalPauseMax` | Thời gian dừng tối đa (ms) | `10000` |
| | `humanTypeMean` | Tốc độ gõ trung bình (ms) | `350` |
| | `humanTypeStd` | Độ lệch chuẩn tốc độ gõ (ms) | `120` |
| | `humanTypeMin` | Tốc độ gõ tối thiểu (ms) | `150` |
| | `humanTypeMax` | Tốc độ gõ tối đa (ms) | `700` |
| | `humanMoveStepsMin` | Số bước di chuột tối thiểu | `10` |
| | `humanMoveStepsMax` | Số bước di chuột tối đa | `25` |
| **Cooldown Variance** | `cooldownVarianceMin` | Hệ số biến động cooldown tối thiểu | `0.5` |
| | `cooldownVarianceMax` | Hệ số biến động cooldown tối đa | `2.5` |
| **Break Settings** | `sessionBreakMin` | Thời gian chạy tối thiểu trước khi nghỉ (ms) | `600000` |
| | `sessionBreakMax` | Thời gian chạy tối đa trước khi nghỉ (ms) | `1800000` |
| | `sessionBreakDurationMin` | Thời gian nghỉ tối thiểu (ms) | `120000` |
| | `sessionBreakDurationMax` | Thời gian nghỉ tối đa (ms) | `600000` |
| **Captcha** | `autoCaptcha` | Bật/tắt tự động giải captcha bằng AI | `true` |
| | `autoCaptchaMaxAttempts` | Số lần AI được phép thử trước khi chuyển manual | `2` |
| | `autoSolveCaptchaDelay` | Delay sau AI predict trước khi gõ captcha (ms) | `5000` |
| | `captchaBanWaitMs` | Thời gian chờ sau khi fail captcha (ms) | `900000` |
| | `staleCaptchaSkipMs` | Bỏ qua captcha cũ trong khoảng thời gian này (ms) | `10000` |

## Tính năng

- **Đa tài khoản**: Grid webview, mỗi acc một cửa sổ Discord riêng
- **Giao diện GUI**: Nút bấm điều khiển, real-time status + log, cửa sổ tự động maximized khi mở
- **Command Queue**: Toggle lệnh (Quest, Shop, Daily, Release, Market...) — bấm lần 1 thêm queue (xanh), lần 2 xoá
- **AI Auto-Solve**: Tự động giải captcha bằng YOLOv8 (cấu hình số lần thử)
- **Webhook / Telegram**: Thông báo captcha, rare, shiny (tag theo profile)
- **Chống phát hiện**: Delay gõ phím Gaussian, scroll ngẫu nhiên, nghỉ giải lao
- **Lock screen**: Tự động tắt auto mode khi màn hình bị khóa, restore khi mở khóa
- **Token auth**: Yêu cầu token khi chạy production, bỏ qua khi dev
- **Quản lý profile**: Thêm/sửa/xoá tài khoản trực tiếp trên GUI

## Chi tiết kỹ thuật

### Spawn

1. Gửi lệnh `;p`
2. Poll DOM lấy embed Pokémon hoang dã cuối cùng
3. Phân tích tên + độ hiếm (từ border color)
4. Chọn ball theo hierarchy, click để bắt
5. Chờ kết quả (caught / broke out)

### Ball theo độ hiếm

| Độ hiếm | Ball tối đa |
|---------|-------------|
| common / uncommon | pokeball |
| rare | greatball |
| super rare | ultraball |
| ultra rare / legendary / shiny | masterball |

### Fishing

1. Gửi `;fish`
2. Chờ embed đại dương → click nút cần câu
3. Chờ Pokémon cắn câu → bắt bằng pokeball (masterball nếu shiny/golden)

### Captcha

1. Phát hiện captcha trong embed → tắt auto mode, lưu state
2. Tải ảnh captcha từ Discord embed (fallback screenshot)
3. Nếu bật AI Auto-Solve: gửi sang AI Worker (YOLOv8) predict
4. Nếu AI predict thành công và còn lượt thử → tự động gõ mã captcha
5. Nếu AI sai → tăng attempt, thử lại nếu còn lượt, nếu hết thì gửi ảnh Telegram + webhook
6. Phát hiện "thank you" hoặc "you can now catch" → restore auto mode
7. Nếu captcha embed biến mất > 90s → auto resume

### Token

- Dùng **ECDSA P-256** (cặp khoá bất đối xứng) qua `crypto.createSign` / `crypto.createVerify`
- Token format: `base64url(payload).base64url(signature)`
- App nhúng public key, chỉ verify được; private key nằm riêng trên máy admin

## Cấu trúc project

```
├── package.json
├── settings.json                # Settings (production)
├── settings.Development.json    # Settings (development)
├── profiles.json                # Danh sách tài khoản (production)
├── profiles.Development.json    # Danh sách tài khoản (development)
├── ecdsa-private.pem            # Private key ECDSA (gitignored, chỉ admin)
├── PRODUCTION.md                # Hướng dẫn sử dụng production
├── build/
│   └── icon.ico
├── tools/
│   ├── generate-token.js
│   ├── gen-token-ui.js
│   ├── gen-token.html
│   ├── gen-token-preload.js
│   └── generate-icon.js
├── src/
│   ├── main/
│   │   ├── main.js              # Electron main process
│   │   ├── bot.js               # BotInstance class
│   │   ├── config.js            # Cấu hình
│   │   ├── token.js             # Token validation
│   │   ├── notifier.js          # Webhook + Telegram
│   │   ├── stats.js             # Thống kê
│   │   ├── icon.js              # App icon
│   │   ├── ai-worker.js         # AI Worker bridge (spawn Python)
│   │   └── human-behavior.js
│   └── renderer/
│       ├── index.html
│       ├── login.html
│       ├── renderer.js
│       └── preload.js
├── release/                     # Build output (gitignored)
├── poke_<tên>.log           # Log riêng từng profile
└── poke_stats_<tên>.json    # Stats riêng từng profile
```
