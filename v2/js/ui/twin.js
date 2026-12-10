import { assetUrl, compress, toBase64 } from "../core/image.js";
import { removeBackground } from "../core/background.js";
import { falFaceSwap, falRemoveBg } from "../engines/fal.js";
import { setTwin, get, modelFiles } from "../core/store.js";
import { loadConfig } from "../core/config.js";
import { showToast } from "./toast.js";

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
  if (!navigator.mediaDevices?.getUserMedia) return showToast("此瀏覽器不支援相機", "error");
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    $("camera-video").srcObject = cameraStream;
    $("camera-modal").hidden = false;
  } catch {
    showToast("無法存取相機，請確認權限", "error");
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

  $("btn-create-twin")?.addEventListener("click", async () => {
    const file = $("twin-file")?.files?.[0];
    const source = capturedPhoto || (file ? await blobToDataUrl(file) : null);
    if (!source) return showToast("請先選擇照片或用相機自拍", "warning");
    const mode = document.querySelector('input[name="twin-mode"]:checked')?.value || "head";
    const btn = $("btn-create-twin");
    btn.disabled = true;
    btn.textContent = "建立中…";
    try {
      const src = source;
      let img = src;

      // Free on-device cutout first. Only fall back to a paid API when the
      // user has actually configured a key — never hit the stale demo key.
      let cutout = await removeBackground(src);
      if (!cutout && loadConfig().falKey?.trim()) {
        const url = await falRemoveBg(src);
        cutout = url ? await dataUrlOf(assetUrl(url)) : src;
      }
      cutout = cutout ? await dataUrlOf(cutout) : src;

      if (mode === "head" && loadConfig().falKey?.trim()) {
        const model = await toBase64(assetUrl(modelFiles[get("modelIndex")]), { maxDim: 768, quality: 0.8 });
        const swapped = await falFaceSwap(src, model);
        if (swapped) img = await dataUrlOf(assetUrl(swapped));
        else img = cutout;
      } else {
        if (mode === "head") showToast("未設定 fal.ai Key，已改用全身照模式建立分身", "warning");
        img = cutout;
      }

      const actualMode = mode === "head" && loadConfig().falKey?.trim() ? "head" : "full";
      const profile = { img, type: actualMode, h: Number($("twin-height")?.value) || 165, w: Number($("twin-weight")?.value) || 55 };
      setTwin(profile);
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
