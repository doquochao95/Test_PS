## Objective
- Hoàn thiện auto Luân Hồi Tháp trong `xola.js`: đúng luật cooldown skill (tick như NPC, giữ CD qua tầng), chọn button đúng DOM, xử lý chuỗi embed buff → battle → boss → gamble
- Test bằng harness `D:\Test_PS\test-bot\tower-sim.js` + bot ảo `D:\Test_PS\test-bot\index.js` (`!luanhoi`)

## Important Details — FORMAT REAL (từ mô tả user, cực kỳ quan trọng)
- **Buff embed**: title `🌀 Luân Hồi Tháp — Tầng n`, dòng 2 `{tên user} — Chọn 1 cổng!`, có `❤️ 5112/5112 (100%)` nhưng KHÔNG có `📊 Trạng Thái` → detectPhase = buff. 4 nút rarity **RANDOM** (`🟢 Phàm | 🔵 Linh | 🟣 Huyền | 🟡 Thiên`) → bot chọn hiếm nhất, ngang điểm chọn nút phải nhất.
- **Battle quái thường**: title `🌀 Luân Hồi Tháp — Tầng n`, `📊 Trạng Thái` trên 1 dòng, **dòng kế = HP NGƯỜI CHƠI**: `Thích Cúng Dường 5112/5112 (100%)`, rồi `🟩🟩🟩🟩🟩🟩🟩🟩 🗡️⏳2 ☠️✅ 🔮✅` (hiển thị CD game), `⚔️ ATK: 1254-1537 🛡️ DEF: 985`, rồi quái `💪 Bất Tử Chi Vương 960/960 (100%)`, `🚪 🔵 Linh`, `🌀 Buff Tích Lũy`, `💡 Thắng boss = chọn tiếp tục hoặc kết thúc nhận FULL thưởng!`. Button: `[⚔️ Chiến đấu, 👊 Kiếm Cơ Bản, 🗡️ Phá Giáp, ☠️ Kịch Độc, 🔮 Hộ Thuẫn, 🛡️ Kim Cương Phục Ma]` → bỏ 1 nút đầu, CD input `i` ⇄ button `i+1`.
- **Boss battle (tầng chia hết 10)**: title `💀 BOSS Luân Hồi Tháp — Tầng 10`, quái `BOSS T10 - THỦ HỘ LUÂN HỒI 4836/4836 (100%)`. Button: `[⚔️, 🏁 Kết thúc, 👊, 🗡️, ☠️, 🔮, 🛡️]` — **🏁 Kết thúc xen giữa button 0 và 1** → bỏ 2 nút đầu, button 2 = slot 0. (Code hiện tại `for bi=2` ĐÚNG.)
- **Hạ gục boss**: title `🎉 Hạ Gục Boss Tầng n!`, text `Ngươi đã đánh bại boss! Giờ là lúc quyết định:`, `⚔️ Tiếp Tục — Chọn độ khó cho 10 tầng tiếp theo!` / `🏆 Kết Thúc — Nhận TOÀN BỘ thưởng...`, `💰 Tích lũy: 1855🪙`, `💎 Đá: SC:2 TC:0 CC:0`, `🧩 Mảnh set: 0 loại`. 2 button: `[⚔️ Tiếp Tục, 🏆 Kết Thúc]` → bot **đợi user**; timeout → click nút cuối (Kết Thúc).
- **Đánh cược (sau khi chọn Tiếp Tục)**: title `🎲 Đánh Cược Độ Khó — Sau Tầng 10`, `⚔️ Chọn 1 trong 4 hướng — độ khó bị ẩn!`, `⬆️⬇️⬅️➡️ ...`, `🏃 Hoặc Rút Lui (10% thưởng)`. Button: 4 hướng + `🏃 Rút Lui` (cuối). Bot **đợi user** chọn hướng (→ buff tầng kế) hoặc Rút Lui (→ end-lose 10%). Timeout → click nút cuối (Rút Lui).
- **End message KHÔNG embed** (đọc qua getLastMessageText): win = `🏆 Kết Thúc Luân Hồi Tháp!` + `💰/💎/⭐`; lose = `💀 Ngã Xuống Luân Hồi Tháp!` + 10%.
- Flow: buff → battle → ... → boss → Hạ Gục Boss (đợi) → Tiếp Tục → Đánh Cược (đợi) → hướng → buff → lặp. `difficulty-select` (`Chọn độ khó`) hiếm khi dùng vì gamble cover.

## Model CD (đã chốt)
- Skill click → CD = cdValues[idx]; tick như NPC. Lượt dứt điểm (quái/boss chết) → **chỉ skill dứt điểm giảm 1**, skill khác giữ nguyên. Không reset CD qua tầng/boss.
- Độ ưu tiên: order ngược `[7..0]` → skill 0 (Kiếm Cơ Bản) dùng cuối. needHeal=true → Hộ Thuẫn (3) lên đầu; HP đầy → loại 3.
- cdValues test: `[0,2,2,2,null,null,null,null]`.
- **`parsePlayerHealth` ĐÃ SỬA trong xola.js** (dòng ~35): `Trạng Thái(.+?)...` → `Trạng Thái([\s\S]+?)...` vì `.` không qua newline — embed real có "📊 Trạng Thái" 1 dòng rồi "Tên HP" dòng kế. Trước khi sửa `needHeal` luôn false. Dòng HP đầu sau Trạng Thái = HP NGƯỜI CHƠI (không phải quái).

## Work State
### Completed
- **Harness `test-bot/tower-sim.js`** (format real, 3 scenario) — **TẤT CẢ PASS**:
  - UNIT detectPhase format real + parsePlayerHealth đọc HP người chơi (5112/5112, boss 7668/10735)
  - A: full tower 5 tầng (boss 3 & 5) user chơi tiếp → gamble → hướng → ... → Kết Thúc: 38 clicks, 0 lỗi (CD/CD range/heal/order/kill/buff Thiên)
  - B: boss-defeated timeout → auto Kết Thúc → end-win
  - C: gamble Rút Lui → end-lose (Ngã Xuống)
- **`test-bot/index.js`**: cập nhật toàn bộ embed theo format real (buff random rarity, battle player-first, boss có 🏁 Kết thúc, Hạ Gục Boss, Đánh Cược 4 hướng + Rút Lui, end message không embed). `!luanhoi`/`!towerstop`.
- `src/main/xola.js`: chỉ sửa `parsePlayerHealth` dòng 35 (cross newline). `node --check` pass.
- Chưa sửa thứ tự detectPhase — đã đúng với format real (boss-gamble trước difficulty-select, boss-battle sau battle, buff không cần Trạng Thái).

### Active
- (none — chờ live test)

### Blocked
- (none)

## Next Move
1. Live test: restart main bot + `node index.js` (test-bot), gõ `!luanhoi` → theo dõi `[TOWER]` log: `Phase`, `Click skill X | CD`, `Tick all`, `Dứt điểm`, `Đợi user quyết định`.
2. Tại `Hạ Gục Boss`: user click ⚔️ Tiếp Tục → đánh cược → chọn hướng (hoặc để timeout). Tại Kết Thúc → nhận end message.
3. Xác nhận CD giữ qua boss, chỉ skill dứt điểm giảm 1.

## Relevant Files
- `D:\Test_PS\src\main\xola.js`: logic chính (parsePlayerHealth dòng 35 đã sửa)
- `D:\Test_PS\test-bot\tower-sim.js`: harness (chạy `node tower-sim.js`)
- `D:\Test_PS\test-bot\index.js`: bot ảo Discord game
- `D:\Test_PS\src\main\bot-base.js`: exec/getLastEmbed/getLastMessageText
