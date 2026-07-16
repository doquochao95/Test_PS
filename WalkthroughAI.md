# Báo cáo tích hợp YOLOv8 giải CAPTCHA vào Poke Bot

Tài liệu này hướng dẫn chi tiết cách thức hoạt động và cách khởi chạy module AI (YOLOv8) vừa được tích hợp vào dự án.

## 1. Cơ chế hoạt động (Worker Process)

Dự án hiện tại được chia làm 2 tiến trình chạy song song:

- **Tiến trình 1 (Node.js/Electron):** Chạy Bot Poke. File `src/main/bot.js` khi gặp CAPTCHA sẽ chụp ảnh hoặc tải ảnh từ URL, gửi qua `src/main/ai-worker.js` để dự đoán.
- **Tiến trình 2 (Python Worker):** Nằm trong thư mục `python_ai/predict_worker.py`. Đây là một script Python chạy dưới dạng process con (child process) do Node.js spawn, giao tiếp qua stdin/stdout bằng JSON. Nó dùng file `best.pt` (Mô hình YOLOv8) để dò tìm các chữ số, sắp xếp từ trái qua phải và trả về kết quả.

### Luồng xử lý captcha hiện tại:

1. Bot phát hiện captcha qua Discord embed → `handleCaptcha()` được gọi
2. Lưu state auto modes, tắt hết auto spawn/fish/battle/swap
3. Lấy ảnh captcha (từ URL embed → fallback screenshot)
4. Thử AI giải nếu `AUTO_CAPTCHA = true`:
   - Gửi ảnh base64 qua `ai-worker.js` → `predict_worker.py` qua stdin
   - Worker dùng YOLOv8 predict, trả về JSON `{"predicted": "123456"}`
   - Nếu predict thành công và `aiCaptchaAttempts < AUTO_CAPTCHA_MAX_ATTEMPTS`: gõ mã captcha qua `clearAndType`
   - **AI thành công**: không gửi thông báo Discord/Telegram, tự động resume khi có "thank you"
   - **AI thất bại** (captcha mới xuất hiện): tăng `aiCaptchaAttempts`, còn lượt thử thì chờ AI thử lại, hết lượt thì gửi webhook + ảnh Telegram cho user giải tay
5. **idleHandler** chạy liên tục để kiểm tra:
   - "thank you" hoặc "you can now catch" → captcha solved → restore state
   - "temporarily banned" → chờ `CAPTCHA_BAN_WAIT_MS` rồi resume
   - Captcha embed biến mất > 90s → auto resume

### Cấu hình liên quan (trong Settings UI):

| Setting | Mô tả | Mặc định |
|---|---|---|
| AI Auto Solve | Bật/tắt tự động giải captcha bằng AI | true |
| AI Max Attempts | Số lần AI được phép thử trước khi chuyển manual | 2 |
| Auto Captcha (ms) | Delay sau AI predict trước khi gõ captcha (nhân Cooldown Variance) | 5000 |
| Ban Wait (ms) | Thời gian chờ khi bị ban captcha trước khi resume | 900000 |
| Stale Skip (ms) | Bỏ qua captcha cũ ngay sau khi hết ban | 10000 |

## 2. Hướng dẫn cài đặt lần đầu

Yêu cầu: Máy tính cần cài đặt sẵn Python (3.13).

1. Mở Terminal / PowerShell và trỏ vào thư mục `python_ai`:
   ```bash
   cd python_ai
   ```
2. Cài đặt các thư viện cần thiết (khuyến nghị dùng môi trường ảo - virtualenv):
   ```bash
   python -m pip install -r requirements.txt
   ```
   *(Lưu ý: Vì máy bạn có GPU NVIDIA, hãy đảm bảo bạn cài đặt PyTorch phiên bản hỗ trợ CUDA (ví dụ: `python -m pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu124`) để model chạy mượt và nhanh hơn bản CPU).*

## 3. Gán nhãn (Labeling) và Huấn luyện (Train) mô hình ban đầu

Hiện tại API đang cần tìm file mô hình tên là `best.pt` nằm trong thư mục `python_ai`. Bạn cần gán nhãn cho ảnh CAPTCHA trước, sau đó mới train được model.

### Bước 3.1: Gán nhãn cho ảnh (Labeling)

Gán nhãn là quá trình "dạy" AI biết: trong bức ảnh CAPTCHA, vị trí nào chứa con số nào. AI YOLOv8 yêu cầu dữ liệu này phải được lưu dưới dạng file `.txt`.

#### Cách A: Dùng web MakeSense.ai (Khuyên dùng - Nhanh, không cần cài đặt)

Trang web chạy hoàn toàn trên trình duyệt, ảnh không bị tải lên mạng nên rất an toàn.

1. Truy cập: https://www.makesense.ai/ và bấm **Get Started**.
2. Kéo thả ảnh từ thư mục `python_ai/dataset/images` vào ô giữa màn hình.
3. Chọn **Object Detection**.
4. Tạo 10 nhãn lần lượt: `0`, `1`, `2`, `3`, `4`, `5`, `6`, `7`, `8`, `9`. Bấm **Start Project**.
5. Dùng chuột vẽ hình chữ nhật bao quanh từng con số trong ảnh (vẽ sát viền số nhất có thể).
6. Sau khi vẽ, ở cột bên phải, tích chọn nhãn tương ứng (VD: vẽ quanh số 4 thì chọn nhãn `4`).
7. Làm xong 1 ảnh, bấm phím **D** để qua ảnh tiếp.
8. Sau khi gán xong (khuyến nghị tối thiểu 100-200 ảnh), vào menu **Actions** → **Export Annotations** → Chọn **YOLO format** → **Export**.
9. Giải nén file `.zip` tải về, copy toàn bộ file `.txt` vào thư mục `python_ai/dataset/labels/`.

#### Cách B: Dùng phần mềm LabelImg (Không khuyên dùng)

> ⚠️ **Lưu ý:** LabelImg hiện tại **không tương thích** với Python 3.13. Nếu bạn muốn dùng phần mềm offline, hãy thử [CVAT](https://github.com/opencv/cvat) hoặc [Label Studio](https://labelstud.io/). Tuy nhiên, MakeSense.ai (Cách A) là lựa chọn nhanh và tiện nhất.

> **Mẹo:** Chỉ cần gán nhãn cẩn thận khoảng 100-200 ảnh đầu tiên. Sau khi train AI khôn lên, có thể dùng chính AI đó để hỗ trợ gán nhãn tự động cho các ảnh còn lại!

### Bước 3.2: Huấn luyện mô hình (Training)

Sau khi đã có ảnh trong `dataset/images/` và file nhãn `.txt` tương ứng trong `dataset/labels/`, tiến hành train:

1. Dùng dòng lệnh ultralytics để train:
   ```bash
   yolo task=detect mode=train model=yolov8s.pt data=dataset\your_dataset_config.yaml epochs=300 imgsz=320 patience=50 hsv_h=0.05 hsv_s=0.8 hsv_v=0.6 mosaic=1.0 mixup=0.2 copy_paste=0.1 erasing=0.4 device=0
   ```
   Retrain:
   ```bash
   yolo task=detect mode=train model=best.pt data=dataset\your_dataset_config.yaml epochs=300 imgsz=320 patience=0 hsv_h=0.05 hsv_s=0.8 hsv_v=0.6 mosaic=1.0 mixup=0.2 copy_paste=0.1 erasing=0.4 device=0
   ```
   *(Tham số `device=0` nghĩa là dùng GPU đầu tiên. Nếu chỉ dùng CPU thì đổi thành `device=cpu`).*
2. Sau khi train xong, copy file trọng số tốt nhất (`runs/detect/train/weights/best.pt`) ra thư mục gốc `python_ai/`.

## 4. Cách khởi chạy

Chỉ cần chạy bot như bình thường, AI Worker tự động được spawn từ `main.js`:
```bash
npm start
```

Không cần bật riêng Python worker.

## 5. Các file quan trọng

| File | Vai trò |
|---|---|
| `src/main/ai-worker.js` | Node.js bridge, spawn Python worker, giao tiếp stdin/stdout, timeout 30s |
| `src/main/bot.js` | Xử lý captcha: handleCaptcha, idleHandler, checkCaptcha, typeCode |
| `python_ai/predict_worker.py` | Python script nhận ảnh base64, predict YOLOv8, trả JSON |
| `python_ai/best.pt` | Model weights (cần tự train) |
