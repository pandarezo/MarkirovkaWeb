// Локальные штрихкоды MarkirovkaWeb.
// Не зависит от внешних CDN/библиотек.

const EAN_L = [
  "0001101","0011001","0010011","0111101","0100011",
  "0110001","0101111","0111011","0110111","0001011"
];
const EAN_G = [
  "0100111","0110011","0011011","0100001","0011101",
  "0111001","0000101","0010001","0001001","0010111"
];
const EAN_R = [
  "1110010","1100110","1101100","1000010","1011100",
  "1001110","1010000","1000100","1001000","1110100"
];
const EAN_PARITY = [
  "LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG",
  "LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"
];

function normalizeEan13(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 13) return digits;
  if (digits.length === 14 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length === 12) {
    const body = digits;
    let sum = 0;
    for (let i = 0; i < body.length; i++) sum += Number(body[i]) * (i % 2 ? 3 : 1);
    return body + String((10 - (sum % 10)) % 10);
  }
  return "";
}

export function drawEan13(canvas, value, options = {}) {
  if (!canvas) throw new Error("Canvas для EAN-13 не найден.");
  const ean = normalizeEan13(value);
  if (!ean) throw new Error("Некорректный GTIN для EAN-13.");

  // Используем тот же проверенный bwip-js, что и в рабочей версии.
  // Это даёт качественный EAN-13 и одинаковое кодирование на разных ПК.
  if (!window.bwipjs) {
    throw new Error("Библиотека bwip-js не загружена.");
  }

  window.bwipjs.toCanvas(canvas, {
    bcid: "ean13",
    text: ean,
    scale: Number(options.scale) || 3,
    height: Number(options.height) || 12,
    includetext: true,
    textxalign: "center",
    textsize: Number(options.textsize) || 9,
    paddingwidth: 0,
    paddingheight: 0,
    backgroundcolor: "FFFFFF"
  });

  return canvas;
}

export { normalizeEan13 };
