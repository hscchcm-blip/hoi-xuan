/**
 * Compresses a user-selected QR image (bank / MoMo / ZaloPay screenshot) in-browser
 * onto an offscreen canvas with a crisp white background so QR scanners read it effortlessly
 * while keeping the base64 payload compact (~30–90 KB) for instant Supabase sync.
 */
export async function compressQrImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chọn file ảnh (JPG, PNG, WebP).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không đọc được file ảnh này.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File ảnh không hợp lệ hoặc bị hỏng.'));
    el.src = dataUrl;
  });

  const encode = (maxSide: number, quality: number): string => {
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');

    // Crisp white backdrop ensures transparent PNG QR codes stay 100% scannable
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  };

  let out = encode(560, 0.84);
  if (out.length > 220_000) {
    out = encode(460, 0.76);
  }
  if (out.length > 240_000) {
    out = encode(380, 0.68);
  }
  if (out.length > 255_000) {
    throw new Error('Ảnh quá lớn — hãy cắt gọn chỉ lấy phần mã QR rồi tải lên lại nhé!');
  }
  return out;
}
