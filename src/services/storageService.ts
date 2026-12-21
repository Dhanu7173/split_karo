import { supabase, unwrap } from '@/lib/supabase'

const TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Resizes a photo to a JPEG that uploads quickly on mobile data. Also drops EXIF location. */
export async function compressImage(file: Blob, maxSide = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('That file is not an image we can read. Try a JPG or PNG.')
  })
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not process that image.'))), 'image/jpeg', 0.82))
}

/** Uploads a public image (avatar or trip cover) and returns its URL. */
export async function uploadPublicImage(bucket: 'avatars' | 'group-images', userId: string, file: Blob): Promise<string> {
  const image = await compressImage(file, bucket === 'avatars' ? 512 : 1600)
  const path = `${userId}/${crypto.randomUUID()}.jpg`
  await unwrap(supabase.storage.from(bucket).upload(path, image, { contentType: 'image/jpeg', cacheControl: '31536000' }))
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

/** Uploads an already compressed receipt. `id` makes a retry land on the same path. */
export async function uploadReceipt(groupId: string, id: string, image: Blob): Promise<string> {
  const path = `${groupId}/${id}.jpg`
  const { error } = await supabase.storage.from('receipts').upload(path, image, { contentType: TYPES.includes(image.type) ? image.type : 'image/jpeg' })
  // "Already exists" means an earlier attempt got through.
  if (error && !/already exists|duplicate/i.test(error.message)) await unwrap(Promise.resolve({ data: null, error }))
  return path
}

export async function getReceiptUrl(path: string): Promise<string> {
  const data = await unwrap<{ signedUrl: string }>(supabase.storage.from('receipts').createSignedUrl(path, 600))
  return data.signedUrl
}
