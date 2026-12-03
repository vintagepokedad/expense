// Holds the photo just taken on the Home screen while the Capture screen opens.
let photo = null

export function setPendingPhoto(file) {
  photo = file
}

export function takePendingPhoto() {
  const p = photo
  photo = null
  return p
}
