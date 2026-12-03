/* =====================================================================
   imagenes.js — Prepara las imágenes antes de subirlas
   La imagen se vuelve a dibujar en un <canvas> y se exporta como JPEG:
     · queda pequeña (rápida de subir y de cargar)
     · se eliminan los metadatos (EXIF con ubicación GPS, etc.)
     · si el archivo no es una imagen real, falla aquí y no se sube
   ===================================================================== */

/* Devuelve un Blob JPEG. recorteCuadrado = true para fotos de perfil. */
export async function comprimirImagen(archivo, { maxLado = 512, calidad = 0.85, recorteCuadrado = false } = {}) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(archivo);
  } catch {
    throw new Error('El archivo no es una imagen válida');
  }

  let sx = 0, sy = 0, sw = bitmap.width, sh = bitmap.height;
  if (recorteCuadrado) {
    const lado = Math.min(sw, sh);
    sx = (sw - lado) / 2;
    sy = (sh - lado) / 2;
    sw = sh = lado;
  }
  const escala = Math.min(1, maxLado / Math.max(sw, sh));
  const ancho = Math.round(sw * escala);
  const alto = Math.round(sh * escala);

  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';                    // fondo blanco para PNG transparentes
  ctx.fillRect(0, 0, ancho, alto);
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, ancho, alto);
  bitmap.close?.();

  return new Promise((resolver, rechazar) =>
    canvas.toBlob((b) => (b ? resolver(b) : rechazar(new Error('No se pudo procesar la imagen'))), 'image/jpeg', calidad));
}

export const blobADataUrl = (blob) => new Promise((resolver, rechazar) => {
  const r = new FileReader();
  r.onload = () => resolver(r.result);
  r.onerror = () => rechazar(new Error('No se pudo leer la imagen'));
  r.readAsDataURL(blob);
});

export async function dataUrlABlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}
