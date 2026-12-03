// Shrinks a phone photo to a reasonable size before it's stored or uploaded.
// Receipts stay readable at 1600px, and uploads are much faster on weak signal.
export async function compressImage(file, maxSize = 1600, quality = 0.8) {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
    if (bitmap.close) bitmap.close()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    return blob || file
  } catch (err) {
    console.warn('Could not compress image, using original', err)
    return file
  }
}

export function todayLocal() {
  return new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in local time
}
