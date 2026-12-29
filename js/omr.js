// form.html içindeki sabit milimetrik koordinatlar
// Köşe işaretleri (merkezler):
// TL (Kare): (17.5, 17.5) mm
// TR (Kare): (192.5, 17.5) mm
// BL (Kare): (17.5, 279.5) mm
// BR (Daire): (192.5, 279.5) mm
// İşaretler arası genişlik: 175 mm, yükseklik: 262 mm

const ORIGIN_X_MM = 17.5;
const ORIGIN_Y_MM = 17.5;
const SPAN_W_MM = 175.0;
const SPAN_H_MM = 262.0;

// Sanal düzeltilmiş görüntü boyutu (1 mm = 6 px -> 1050 x 1572 px)
const SCALE = 6;
const WARP_W = Math.round(SPAN_W_MM * SCALE); // 1050
const WARP_H = Math.round(SPAN_H_MM * SCALE); // 1572

const OPTIONS = ['A', 'B', 'C', 'D', 'E'];

function mmToWarped(xMm, yMm) {
  return {
    x: (xMm - ORIGIN_X_MM) * SCALE,
    y: (yMm - ORIGIN_Y_MM) * SCALE
  };
}

// Gri tonlama + Otsu eşikleme
function binarizeImage(imageData) {
  const { width, height, data } = imageData;
  const total = width * height;
  const gray = new Uint8Array(total);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const g = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    gray[i] = g;
    hist[g]++;
  }

  // Otsu eşik hesabı
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);

    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }

  // Koyu pikseller = 1 (siyah), açık pikseller = 0 (beyaz)
  const binary = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    binary[i] = gray[i] < threshold ? 1 : 0;
  }

  return { binary, gray, width, height, threshold };
}

// Bağlantılı bileşen analizi ile içi boş kare ve daire işaretlerini bulma
function findCornerMarkers(binary, width, height) {
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const minArea = (width * height) * 0.00025;
  const maxArea = (width * height) * 0.03;
  const candidates = [];

  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const startIdx = y * width + x;
      if (binary[startIdx] !== 1 || visited[startIdx]) continue;

      let top = 0;
      stack[top++] = startIdx;
      visited[startIdx] = 1;

      let area = 0;
      let sumX = 0;
      let sumY = 0;
      let minX = x, maxX = x, minY = y, maxY = y;

      while (top > 0) {
        const idx = stack[--top];
        const cx = idx % width;
        const cy = (idx / width) | 0;

        area++;
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        // 4-komşuluk
        const n1 = idx - 1;
        if (cx > 0 && binary[n1] === 1 && !visited[n1]) {
          visited[n1] = 1;
          stack[top++] = n1;
        }
        const n2 = idx + 1;
        if (cx < width - 1 && binary[n2] === 1 && !visited[n2]) {
          visited[n2] = 1;
          stack[top++] = n2;
        }
        const n3 = idx - width;
        if (cy > 0 && binary[n3] === 1 && !visited[n3]) {
          visited[n3] = 1;
          stack[top++] = n3;
        }
        const n4 = idx + width;
        if (cy < height - 1 && binary[n4] === 1 && !visited[n4]) {
          visited[n4] = 1;
          stack[top++] = n4;
        }
      }

      if (area < minArea || area > maxArea) continue;

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspect = bw / bh;
      if (aspect < 0.72 || aspect > 1.38) continue;

      const bboxArea = bw * bh;
      const extent = area / bboxArea;
      // İçi boş çerçeve oranı (kare ~0.58, daire ~0.46)
      if (extent < 0.30 || extent > 0.76) continue;

      const centerX = sumX / area;
      const centerY = sumY / area;

      // Merkez bölgesinin beyaz (içi boş) olduğunu doğrula
      const innerR = Math.max(2, Math.floor(Math.min(bw, bh) * 0.16));
      let innerWhite = 0;
      let innerTotal = 0;
      const icx = Math.round(centerX);
      const icy = Math.round(centerY);

      for (let dy = -innerR; dy <= innerR; dy++) {
        for (let dx = -innerR; dx <= innerR; dx++) {
          const px = icx + dx;
          const py = icy + dy;
          if (px >= 0 && px < width && py >= 0 && py < height) {
            innerTotal++;
            if (binary[py * width + px] === 0) innerWhite++;
          }
        }
      }

      if (innerTotal === 0 || innerWhite / innerTotal < 0.75) continue;

      // Daire vs Kare ayırt etme:
      // Dairenin köşeleri (minX,minY vb.) boştur; karenin köşeleri doludur.
      const cornerCheckDist = Math.max(1, Math.round(Math.min(bw, bh) * 0.1));
      const corners = [
        [minX + cornerCheckDist, minY + cornerCheckDist],
        [maxX - cornerCheckDist, minY + cornerCheckDist],
        [minX + cornerCheckDist, maxY - cornerCheckDist],
        [maxX - cornerCheckDist, maxY - cornerCheckDist]
      ];
      let blackCorners = 0;
      for (const [kx, ky] of corners) {
        if (binary[ky * width + kx] === 1) blackCorners++;
      }

      // Köşelerin 3 veya 4'ü siyahsa KARE, 0 veya 1'i siyahsa DAİRE
      const isCircle = blackCorners <= 1 && extent < 0.56;

      candidates.push({
        x: centerX,
        y: centerY,
        area,
        bw,
        bh,
        extent,
        isCircle
      });
    }
  }

  return candidates;
}

// Adaylar arasından 3 kare + 1 daire kombinasyonunu seç
function selectFourMarkers(candidates) {
  if (candidates.length < 4) return null;

  const circles = candidates.filter((c) => c.isCircle);
  const squares = candidates.filter((c) => !c.isCircle);

  if (circles.length === 0 || squares.length < 3) return null;

  // Alanları birbirine yakın olan en iyi 1 daire + 3 kare grubunu bul
  let bestGroup = null;
  let bestScore = Infinity;

  for (const circle of circles) {
    const sortedSquares = [...squares].sort(
      (a, b) => Math.abs(a.area - circle.area) - Math.abs(b.area - circle.area)
    );
    const top3 = sortedSquares.slice(0, 3);
    const all4 = [circle, ...top3];

    const areas = all4.map((m) => m.area);
    const maxA = Math.max(...areas);
    const minA = Math.min(...areas);
    if (maxA / minA > 2.4) continue;

    // 4 noktanın makul bir dörtgen oluşturduğunu kontrol et
    const cx = all4.reduce((s, m) => s + m.x, 0) / 4;
    const cy = all4.reduce((s, m) => s + m.y, 0) / 4;
    const dists = all4.map((m) => Math.hypot(m.x - cx, m.y - cy));
    if (Math.min(...dists) < 40) continue;

    const score = maxA / minA;
    if (score < bestScore) {
      bestScore = score;
      bestGroup = { circle, squares: top3, all4 };
    }
  }

  return bestGroup;
}

// Yön kontrolü:
// Form dikeyken daire SAĞ ALT (BR) köşededir.
// Ödev kuralı: Formun ÜST kenarı kameranın SOLUNA bakmalı (saat yönünün tersine 90°).
// Bu durumda:
// - Formun TL (üst-sol) köşesi -> Görüntüde SOL ALT
// - Formun TR (üst-sağ) köşesi -> Görüntüde SOL ÜST
// - Formun BL (alt-sol) köşesi -> Görüntüde SAĞ ALT
// - Formun BR (alt-sağ, DAİRE) -> Görüntüde SAĞ ÜST
function classifyOrientationAndCorners(group) {
  const { circle, squares, all4 } = group;
  const cx = all4.reduce((s, m) => s + m.x, 0) / 4;
  const cy = all4.reduce((s, m) => s + m.y, 0) / 4;

  // Dairenin merkeze göre kadranı
  const isRight = circle.x > cx;
  const isTop = circle.y < cy;

  // Doğru yön: Daire SAĞ ÜST kadranında olmalı (Üst kenar sola bakıyor)
  if (!(isRight && isTop)) {
    let hint = 'Formun ÜST kenarı kameranın SOLUNA bakacak şekilde çevirin.';
    if (!isRight && !isTop) {
      hint = 'Form ters (sağa yatık) duruyor. Üst kenar SOLA bakacak şekilde 180° döndürün.';
    } else if (!isRight && isTop) {
      hint = 'Form dikey baş aşağı duruyor. Üst kenar SOLA bakacak şekilde 90° saat yönünde çevirin.';
    } else if (isRight && !isTop) {
      hint = 'Form dikey duruyor. Üst kenar SOLA bakacak şekilde saat yönünün tersine 90° çevirin.';
    }
    return { validOrientation: false, orientationMessage: hint };
  }

  // Kalan 3 kareyi kadranlara yerleştir:
  // Sol Üst (görüntü) -> Formun TR'si
  // Sol Alt (görüntü) -> Formun TL'si
  // Sağ Alt (görüntü) -> Formun BL'si
  let formTR = null;
  let formTL = null;
  let formBL = null;

  for (const sq of squares) {
    const r = sq.x > cx;
    const t = sq.y < cy;
    if (!r && t) formTR = sq;
    else if (!r && !t) formTL = sq;
    else if (r && !t) formBL = sq;
  }

  if (!formTL || !formTR || !formBL) {
    return {
      validOrientation: false,
      orientationMessage: 'Dört köşe işareti düzgün hizalanamadı, formu paralel tutun.'
    };
  }

  return {
    validOrientation: true,
    corners: {
      tl: formTL,
      tr: formTR,
      bl: formBL,
      br: circle
    }
  };
}

// 8x8 Gauss eliminasyonu ile Homografi matrisi (Sanal Düzlem -> Kaynak Görüntü)
function computeHomography(srcPts, dstPts) {
  // srcPts: sanal düzlem koordinatları [(0,0), (W,0), (0,H), (W,H)]
  // dstPts: kamera görüntüsündeki karşılıkları [tl, tr, bl, br]
  const A = [];
  const b = [];

  for (let i = 0; i < 4; i++) {
    const x = srcPts[i].x;
    const y = srcPts[i].y;
    const u = dstPts[i].x;
    const v = dstPts[i].y;

    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);

    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const n = 8;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
    }
    [A[i], A[maxRow]] = [A[maxRow], A[i]];
    [b[i], b[maxRow]] = [b[maxRow], b[i]];

    if (Math.abs(A[i][i]) < 1e-10) return null;

    for (let k = i + 1; k < n; k++) {
      const factor = A[k][i] / A[i][i];
      for (let j = i; j < n; j++) A[k][j] -= factor * A[i][j];
      b[k] -= factor * b[i];
    }
  }

  const h = new Array(8);
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let j = i + 1; j < n; j++) sum -= A[i][j] * h[j];
    h[i] = sum / A[i][i];
  }

  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

// Homografi kullanarak sanal düzlemde baloncuk merkezindeki doluluk oranını ölç
function measureBubbleFill(binary, width, height, H, xMm, yMm, diameterMm) {
  const center = mmToWarped(xMm, yMm);
  // Baloncuğun dış çember çizgisini hariç tutmak için yarıçapın %72'sini örnekle
  const radiusPx = (diameterMm * 0.5 * 0.72) * SCALE;
  const r2 = radiusPx * radiusPx;

  let blackCount = 0;
  let totalCount = 0;

  const minX = Math.floor(center.x - radiusPx);
  const maxX = Math.ceil(center.x + radiusPx);
  const minY = Math.floor(center.y - radiusPx);
  const maxY = Math.ceil(center.y + radiusPx);

  for (let wy = minY; wy <= maxY; wy++) {
    const dy = wy - center.y;
    for (let wx = minX; wx <= maxX; wx++) {
      const dx = wx - center.x;
      if (dx * dx + dy * dy > r2) continue;

      const denom = H[6] * wx + H[7] * wy + 1;
      if (Math.abs(denom) < 1e-6) continue;

      const sx = Math.round((H[0] * wx + H[1] * wy + H[2]) / denom);
      const sy = Math.round((H[3] * wx + H[4] * wy + H[5]) / denom);

      if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
        totalCount++;
        if (binary[sy * width + sx] === 1) blackCount++;
      }
    }
  }

  return totalCount > 0 ? blackCount / totalCount : 0;
}

/**
 * Tek bir canvas karesi üzerinde tam OMR analizi yapar.
 */
export function processOpticalFrame(sourceCanvas) {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const imageData = ctx.getImageData(0, 0, width, height);

  const { binary } = binarizeImage(imageData);
  const candidates = findCornerMarkers(binary, width, height);
  const group = selectFourMarkers(candidates);

  if (!group) {
    return {
      status: 'NO_MARKERS',
      message: 'Dört köşe işareti (3 kare, 1 daire) algılanamadı.'
    };
  }

  const orientation = classifyOrientationAndCorners(group);
  if (!orientation.validOrientation) {
    return {
      status: 'WRONG_ORIENTATION',
      message: orientation.orientationMessage
    };
  }

  const { tl, tr, bl, br } = orientation.corners;

  const H = computeHomography(
    [
      { x: 0, y: 0 },
      { x: WARP_W, y: 0 },
      { x: 0, y: WARP_H },
      { x: WARP_W, y: WARP_H }
    ],
    [tl, tr, bl, br]
  );

  if (!H) {
    return {
      status: 'HOMOGRAPHY_FAIL',
      message: 'Perspektif düzeltme hesaplanamadı.'
    };
  }

  // 1. 9 Haneli Öğrenci Numarasını Oku
  // form.html: left = (60 + val * 10) mm, top = (62 + row * 8) mm, çap = 7 mm
  const FILL_THRESHOLD = 0.42;
  let studentNo = '';

  for (let row = 0; row < 9; row++) {
    const yMm = 62 + row * 8;
    const markedDigits = [];

    for (let val = 0; val < 10; val++) {
      const xMm = 60 + val * 10;
      const ratio = measureBubbleFill(binary, width, height, H, xMm, yMm, 7.0);
      if (ratio >= FILL_THRESHOLD) {
        markedDigits.push({ val, ratio });
      }
    }

    if (markedDigits.length !== 1) {
      return {
        status: 'INCOMPLETE_READ',
        message: `Öğrenci numarası ${row + 1}. hane okunamadı (boş veya çoklu işaret).`
      };
    }
    studentNo += String(markedDigits[0].val);
  }

  // 2. 25 Sorunun Cevaplarını Oku
  // form.html: colStarts = [25, 82.5, 140], startY = 145 + row * 13, x = startX + 6 + o * 9, çap = 6.5 mm
  const colStarts = [25, 82.5, 140];
  const answers = [];

  for (let q = 0; q < 25; q++) {
    const col = Math.floor(q / 10);
    const row = q % 10;
    const startX = colStarts[col];
    const yMm = 145 + row * 13;

    const selected = [];
    const ratios = {};

    for (let o = 0; o < 5; o++) {
      const xMm = startX + 6 + o * 9;
      const ratio = measureBubbleFill(binary, width, height, H, xMm, yMm, 6.5);
      ratios[OPTIONS[o]] = Math.round(ratio * 100);
      if (ratio >= FILL_THRESHOLD) {
        selected.push(OPTIONS[o]);
      }
    }

    answers.push({
      question: q + 1,
      selected, // [] -> boş, ['A'] -> tek cevap, ['A','C'] -> mükerrer
      ratios
    });
  }

  return {
    status: 'SUCCESS',
    studentNo,
    answers,
    orientationText: 'Saat yönünün tersinde (90°)',
    markers: { tl, tr, bl, br }
  };
}
