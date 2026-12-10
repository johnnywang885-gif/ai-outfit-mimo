import { assetUrl, compress, toBase64 } from "../core/image.js";
import { removeBackground } from "../core/background.js";
import { falFaceSwap, falRemoveBg } from "../engines/fal.js";
import { setTwin, get, modelFiles } from "../core/store.js";
import { loadConfig } from "../core/config.js";
import { showToast } from "./toast.js";
import { swapFace } from "../engines/face-swap.js";
import { beginHUD, report, finishHUD } from "./hud.js";

const $ = (id) => document.getElementById(id);

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function dataUrlOf(source) {
  if (/^data:/.test(source)) return source;
  const res = await fetch(source);
  return blobToDataUrl(await res.blob());
}

let cameraStream = null;
let capturedPhoto = null;

async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) return showToast("此瀏覽器不支援相機，請改用選擇檔案", "error");
  if (!window.isSecureContext) return showToast("相機需要 HTTPS 或 localhost，請改用選擇檔案", "error");
  try {
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    } catch {
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
    $("camera-video").srcObject = cameraStream;
    $("camera-modal").hidden = false;
  } catch (err) {
    showToast(`無法存取相機（${err?.name || "權限"}），請改用選擇檔案`, "error");
  }
}

function closeCamera() {
  $("camera-modal").hidden = true;
  cameraStream?.getTracks().forEach((track) => track.stop());
  cameraStream = null;
  if ($("camera-video")) $("camera-video").srcObject = null;
}

function captureCamera() {
  const video = $("camera-video");
  if (!video?.videoWidth) return showToast("相機尚未準備好", "warning");
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  capturedPhoto = canvas.toDataURL("image/jpeg", 0.85);
  closeCamera();
  showToast("照片已拍攝，按「建立分身」即可使用", "success");
}

export function initTwin() {
  const preview = $("twin-preview");
  if (get("twin")?.img) {
    preview.src = get("twin").img;
    preview.hidden = false;
  }

  const applyFace = async (selfie) => {
    const signal = beginHUD("正在執行人臉置換…");
    report("準備自拍與模特兒素材…", 1);
    try {
      const out = await swapFace({
        selfie,
        model: modelFiles[get("modelIndex")],
        report,
        signal,
      });
      const data = await dataUrlOf(out.url);
      setTwin({
        ...(get("twin") || {}),
        img: data,
        original: selfie,
        type: "head",
        faceSwapped: true,
        engine: out.engine,
      });
      preview.src = data;
      preview.hidden = false;
      finishHUD("人臉置換完成");
      showToast(`人臉已套用至模特兒（${out.engine}）`, "success");
      return true;
    } catch (err) {
      finishHUD("換臉失敗");
      if (!signal.aborted) showToast(`換臉失敗：${err.message}`, "error");
      return false;
    }
  };

  $("btn-create-twin")?.addEventListener("click", async () => {
    const file = $("twin-file")?.files?.[0];
    const source = capturedPhoto || (file ? await blobToDataUrl(file) : null);
    if (!source) return showToast("請先選擇照片或用相機自拍", "warning");
    const mode = document.querySelector('input[name="twin-mode"]:checked')?.value || "head";
    const btn = $("btn-create-twin");
    const h = Number($("twin-height")?.value) || 165;
    const w = Number($("twin-weight")?.value) || 55;
    btn.disabled = true;
    btn.textContent = "建立中…";
    try {
      if (mode === "head") {
        // Original flow: save the selfie as the profile first, then render it
        // onto the currently selected model.
        setTwin({ img: source, type: "head", h, w });
        preview.src = source;
        preview.hidden = false;
        capturedPhoto = null;
        showToast("分身已建立，正在進行人臉置換…", "success");
        await applyFace(source);
        return;
      }
      // Full-body mode: just cut out the photo (original Step 2/3).
      let cutout = await removeBackground(source);
      if (!cutout && loadConfig().falKey?.trim()) {
        const url = await falRemoveBg(source);
        cutout = url ? await dataUrlOf(assetUrl(url)) : source;
      }
      const img = cutout ? await dataUrlOf(cutout) : source;
      setTwin({ img, type: "full", h, w });
      preview.src = img;
      preview.hidden = false;
      capturedPhoto = null;
      showToast("數位分身已建立", "success");
    } catch (err) {
      showToast(`建立失敗：${err.message}`, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "建立分身";
    }
  });

  $("btn-apply-face")?.addEventListener("click", async () => {
    const twin = get("twin");
    if (!twin?.img) return showToast("請先建立分身", "warning");
    await applyFace(twin.original || twin.img);
  });

  $("btn-clear-twin")?.addEventListener("click", () => {
    setTwin(null);
    preview.hidden = true;
    showToast("已清除分身");
  });

  $("btn-twin-camera")?.addEventListener("click", openCamera);
  $("btn-camera-capture")?.addEventListener("click", captureCamera);
  $("btn-camera-close")?.addEventListener("click", closeCamera);
  $("camera-modal")?.addEventListener("click", (e) => {
    if (e.target === $("camera-modal")) closeCamera();
  });
  $("twin-file")?.addEventListener("change", () => { capturedPhoto = null; });
}
