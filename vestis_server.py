import http.server
import json
import os
import sys
import base64
import uuid
import urllib.request
import urllib.parse
import glob

def load_dotenv():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env')
    if not os.path.exists(path):
        return
    with open(path, encoding='utf-8') as handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, value = line.split('=', 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"\''))


load_dotenv()

CF_ACCOUNT_ID = os.environ.get("CF_ACCOUNT_ID", "")
CF_API_TOKEN = os.environ.get("CF_API_TOKEN", "")
CF_MODEL = "@cf/black-forest-labs/flux-2-klein-4b"


def data_url_to_bytes(value):
    """data:image/jpeg;base64,xxx -> (bytes, mime)"""
    if not isinstance(value, str) or not value.startswith("data:"):
        raise ValueError("需要提供 data URL 圖片")
    header, payload = value.split(",", 1)
    mime = header.split(";")[0].replace("data:", "") or "image/png"
    return base64.b64decode(payload), mime


def build_multipart(fields):
    boundary = "----vestis" + uuid.uuid4().hex
    chunks = []
    for name, value in fields:
        disposition = f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"'
        if isinstance(value, tuple):  # (filename, bytes, mime)
            filename, content, mime = value
            chunks.append(f'{disposition}; filename="{filename}"\r\nContent-Type: {mime}\r\n\r\n'.encode())
            chunks.append(content)
            chunks.append(b"\r\n")
        else:
            chunks.append(f"{disposition}\r\n\r\n{value}\r\n".encode())
    chunks.append(f"--{boundary}--\r\n".encode())
    return boundary, b"".join(chunks)


def image_mime(data_url):
    try:
        encoded = data_url.split(",", 1)[1] if "," in data_url else data_url
        raw = base64.b64decode(encoded[:64], validate=False)
        if raw[:3] == b"\xff\xd8\xff":
            return "data:image/jpeg;base64,"
        if raw[:4] == b"\x89PNG":
            return "data:image/png;base64,"
        if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
            return "data:image/webp;base64,"
    except Exception:
        pass
    return "data:image/png;base64,"


def respond_json(handler, payload, status=200):
    handler.send_response(status)
    handler.send_header("Content-type", "application/json")
    handler.end_headers()
    handler.wfile.write(json.dumps(payload, ensure_ascii=False).encode("utf-8"))

PORT = 8000
payload_data = None
result_data = None

def cleanup_temp_downloads():
    downloads_path = os.path.join(os.path.expanduser('~'), 'Downloads')
    targets = ['model', 'top', 'outer', 'bottom', 'shoes', 'accessory']
    for target in targets:
        # Match target.png and target (1).png, target (2).png etc.
        pattern1 = os.path.join(downloads_path, f"{target}.png")
        pattern2 = os.path.join(downloads_path, f"{target} (*).png")
        
        for file_path in glob.glob(pattern1) + glob.glob(pattern2):
            try:
                if os.path.exists(file_path):
                    os.remove(file_path)
                    print(f"[VESTIS SERVER] Cleaned up downloaded temp file: {file_path}")
            except Exception as e:
                print(f"[VESTIS SERVER] Failed to delete {file_path}: {e}")

class VestisHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Allow CORS for cross-origin Tampermonkey calls and web apps
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_POST(self):
        global payload_data, result_data
        if self.path == '/api/store_payload':
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            try:
                payload_data = json.loads(post_data.decode('utf-8'))
                # Reset previous result when a new payload is set
                result_data = None
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "success"}).encode('utf-8'))
                try:
                    cleanup_temp_downloads()
                except Exception as e:
                    print(f"[VESTIS SERVER] Error cleaning up downloads at start: {e}")
            except Exception as e:
                self.send_response(400)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(e)}).encode('utf-8'))
        elif self.path == '/api/store_result':
            content_length = int(self.headers['Content-Length'])
            post_data = self.rfile.read(content_length)
            try:
                result_data = json.loads(post_data.decode('utf-8'))
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"status": "success"}).encode('utf-8'))
            except Exception as e:
                self.send_response(400)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(e)}).encode('utf-8'))
        elif self.path == '/api/cf-ai':
            try:
                if not CF_ACCOUNT_ID or not CF_API_TOKEN:
                    raise ValueError("伺服器尚未設定 CF_ACCOUNT_ID / CF_API_TOKEN")
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])).decode('utf-8'))
                images = [data_url_to_bytes(body.get('model', ''))]
                for i, garment in enumerate(body.get('garments', [])[:3]):
                    data = garment.get('data') if isinstance(garment, dict) else garment
                    images.append(data_url_to_bytes(data))
                fields = [('prompt', body.get('prompt', 'virtual try-on'))]
                for i, (content, mime) in enumerate(images):
                    fields.append((f'input_image_{i}', (f'image_{i}.png', content, mime)))
                boundary, payload = build_multipart(fields)
                url = f"https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}/ai/run/{CF_MODEL}"
                req = urllib.request.Request(
                    url,
                    data=payload,
                    headers={
                        'Authorization': f'Bearer {CF_API_TOKEN}',
                        'Content-Type': f'multipart/form-data; boundary={boundary}',
                    },
                    method='POST',
                )
                with urllib.request.urlopen(req, timeout=90) as response:
                    result = json.loads(response.read().decode('utf-8'))
                raw = (result.get('result') or {}).get('image') if isinstance(result.get('result'), dict) else None
                raw = raw or (result.get('image') if isinstance(result.get('image'), str) else None)
                if not raw:
                    raise ValueError(str(result.get('errors') or result)[:300])
                # CF sometimes labels a JPEG as PNG; always re-detect from bytes.
                encoded = raw.split(',', 1)[1] if raw.startswith('data:') else raw
                image = image_mime(encoded) + encoded
                respond_json(self, {'image': image})
            except Exception as e:
                respond_json(self, {'error': str(e)}, 500)
        else:
            super().do_POST()

    def do_GET(self):
        global payload_data, result_data
        if self.path == '/api/get_payload':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            if payload_data:
                self.wfile.write(json.dumps(payload_data).encode('utf-8'))
            else:
                self.wfile.write(json.dumps({}).encode('utf-8'))
        elif self.path == '/api/list_models':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            try:
                models_dir = os.path.join(os.getcwd(), '穿搭照片', '女模特兒')
                if os.path.exists(models_dir):
                    valid_exts = {'.png', '.jpg', '.jpeg', '.webp', '.bmp'}
                    files = []
                    for f in os.listdir(models_dir):
                        ext = os.path.splitext(f.lower())[1]
                        if ext in valid_exts:
                            files.append(f"穿搭照片/女模特兒/{f}")
                    files.sort()
                    self.wfile.write(json.dumps({"models": files}).encode('utf-8'))
                else:
                    self.wfile.write(json.dumps({"models": []}).encode('utf-8'))
            except Exception as e:
                print(f"[VESTIS SERVER] Error listing models: {e}")
                self.wfile.write(json.dumps({"error": str(e), "models": []}).encode('utf-8'))
        elif self.path == '/api/get_result':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            if result_data:
                # Consume result on retrieve to avoid duplicate loads
                response_payload = result_data
                result_data = None 
                self.wfile.write(json.dumps(response_payload).encode('utf-8'))
                try:
                    cleanup_temp_downloads()
                except Exception as e:
                    print(f"[VESTIS SERVER] Error cleaning up downloads: {e}")
            else:
                self.wfile.write(json.dumps({}).encode('utf-8'))
        elif self.path.startswith('/api/proxy_image'):
            parsed_url = urllib.parse.urlparse(self.path)
            query_params = urllib.parse.parse_qs(parsed_url.query)
            target_url = query_params.get('url', [None])[0]
            
            if not target_url:
                self.send_response(400)
                self.end_headers()
                self.wfile.write(b"Missing url parameter")
                return
            
            try:
                target_url = urllib.parse.unquote(target_url)
                req = urllib.request.Request(
                    target_url,
                    headers={
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                        'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
                        'Accept-Language': 'zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7',
                        'Referer': target_url
                    }
                )
                with urllib.request.urlopen(req, timeout=15) as response:
                    content_type = response.headers.get('Content-Type', 'image/jpeg')
                    image_data = response.read()
                    
                    self.send_response(200)
                    self.send_header('Content-Type', content_type)
                    self.send_header('Cache-Control', 'public, max-age=86400')
                    self.end_headers()
                    self.wfile.write(image_data)
            except Exception as e:
                self.send_response(500)
                self.end_headers()
                self.wfile.write(f"Proxy error: {str(e)}".encode('utf-8'))
        else:
            super().do_GET()

if __name__ == '__main__':
    # Make sure server directory points to workspace root
    script_dir = os.path.dirname(os.path.abspath(__file__))
    os.chdir(script_dir)
    
    server_address = ('', PORT)
    # Threading prevents a slow /api/proxy_image fetch from blocking result polling.
    httpd = http.server.ThreadingHTTPServer(server_address, VestisHTTPRequestHandler)
    print(f"[VESTIS Server] Running on http://localhost:{PORT}...")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[VESTIS Server] Stopping server...")
        sys.exit(0)
