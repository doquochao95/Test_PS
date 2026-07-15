import os, io, sys, json, time, base64
from PIL import Image
from ultralytics import YOLO

MODEL_PATH = "best.pt"
model = None
if os.path.exists(MODEL_PATH):
    try:
        model = YOLO(MODEL_PATH)
        sys.stderr.write(f"Loaded: {MODEL_PATH}\n")
        sys.stderr.flush()
    except Exception as e:
        sys.stderr.write(f"Error loading model: {e}\n")
        sys.stderr.flush()
else:
    sys.stderr.write(f"Model {MODEL_PATH} not found\n")
    sys.stderr.flush()

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    result = {}
    try:
        data = json.loads(line)
        b64 = data.get("image_base64", "")
        if not b64:
            result = {"error": "Empty image"}
        else:
            t0 = time.time()
            img_data = base64.b64decode(b64)
            img = Image.open(io.BytesIO(img_data)).convert("RGB")
            w, h = img.size
            if max(w, h) > 640:
                ratio = 640.0 / max(w, h)
                img = img.resize((int(w * ratio), int(h * ratio)), Image.LANCZOS)
            if model:
                results = model(img, verbose=False)
                boxes = []
                for r in results:
                    for box in r.boxes:
                        coords = box.xyxy[0].tolist()
                        conf = box.conf[0].item()
                        cls_id = int(box.cls[0].item())
                        cls_name = model.names[cls_id]
                        boxes.append({"x1": coords[0], "name": cls_name, "conf": conf})
                boxes.sort(key=lambda b: b["x1"])
                predicted_text = "".join([b["name"] for b in boxes])
                elapsed = (time.time() - t0) * 1000
                sys.stderr.write(f"[{time.strftime('%H:%M:%S')}] Predict={predicted_text} {elapsed:.0f}ms\n")
                sys.stderr.flush()
                result = {"predicted": predicted_text, "boxes": boxes}
            else:
                result = {"error": "Model not loaded"}
    except Exception as e:
        result = {"error": str(e)}
    sys.stdout.write(json.dumps(result) + "\n")
    sys.stdout.flush()
