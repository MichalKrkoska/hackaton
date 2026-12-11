export function maskPlainBackground(data, width, height) {
  if (width < 64 || height < 64 || data.length !== width * height * 4) return false;
  const count = width * height;
  const samples = [];
  for (let i = 0; i < 32; i++) {
    const x = Math.floor(i * (width - 1) / 31);
    const y = Math.floor(i * (height - 1) / 31);
    samples.push(x, x + width * (height - 1), y * width, y * width + width - 1);
  }
  const [red, green, blue] = [0, 1, 2].map(channel => {
    const values = samples.map(pixel => data[4 * pixel + channel]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  const resemblesBackground = pixel => {
    const index = 4 * pixel;
    return data[index + 3] === 255 &&
      (data[index] - red) ** 2 + (data[index + 1] - green) ** 2 + (data[index + 2] - blue) ** 2 <= 34 ** 2;
  };
  if (samples.filter(resemblesBackground).length < samples.length * 0.92) return false;

  const seen = new Uint8Array(count);
  const queue = new Uint32Array(count);
  let tail = 0;
  function add(pixel) {
    if (seen[pixel] || !resemblesBackground(pixel)) return;
    seen[pixel] = 1;
    queue[tail++] = pixel;
  }
  for (let x = 0; x < width; x++) {
    add(x);
    add(x + width * (height - 1));
  }
  for (let y = 1; y < height - 1; y++) {
    add(y * width);
    add(y * width + width - 1);
  }
  for (let head = 0; head < tail; head++) {
    const pixel = queue[head];
    const column = pixel % width;
    if (column) add(pixel - 1);
    if (column < width - 1) add(pixel + 1);
    if (pixel >= width) add(pixel - width);
    if (pixel < count - width) add(pixel + width);
  }
  if (tail < count * 0.16 || tail > count * 0.83) return false;

  let center = 0;
  let centerRemoved = 0;
  for (let y = Math.floor(height * 0.37); y < height * 0.63; y++) {
    for (let x = Math.floor(width * 0.37); x < width * 0.63; x++) {
      center++;
      centerRemoved += seen[y * width + x];
    }
  }
  if (centerRemoved > center * 0.15) return false;
  for (let i = 0; i < tail; i++) data[4 * queue[i] + 3] = 0;
  return true;
}
