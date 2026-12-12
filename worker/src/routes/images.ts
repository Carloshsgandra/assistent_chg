import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, newId, nowIso, pathId } from '../lib/http';
import { requireAuth } from './auth';

/** O D1 aceita até 2 MB por valor; o navegador reduz a imagem antes de enviar. */
export const MAX_IMAGE_BYTES = 1_900_000;

/** Tipo pelo conteúdo (assinatura do arquivo), nunca pela extensão ou pelo Content-Type enviado. */
export function detectImageType(d: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (d.length >= 3 && d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) return 'image/jpeg';
  if (d.length >= 8 && d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47 && d[4] === 0x0d
    && d[5] === 0x0a && d[6] === 0x1a && d[7] === 0x0a) return 'image/png';
  if (d.length >= 12 && d[0] === 0x52 && d[1] === 0x49 && d[2] === 0x46 && d[3] === 0x46 && d[8] === 0x57
    && d[9] === 0x45 && d[10] === 0x42 && d[11] === 0x50) return 'image/webp';
  return null;
}

/** Lê o campo "file" de um multipart/form-data, valida e guarda. Devolve o id da imagem. */
export async function storeImage(c: AppContext, userId: string): Promise<string> {
  const length = Number(c.req.header('Content-Length') ?? 0);
  if (length > MAX_IMAGE_BYTES + 64_000) {
    throw ApiError.badRequest('IMAGE_TOO_LARGE', 'Imagem grande demais. Use uma de até 1,9 MB.');
  }
  let file: unknown;
  try {
    file = (await c.req.parseBody())['file'];
  } catch {
    throw ApiError.badRequest('IMAGE_REQUIRED', 'Selecione uma imagem.');
  }
  if (!(file instanceof File) || file.size === 0) throw ApiError.badRequest('IMAGE_REQUIRED', 'Selecione uma imagem.');
  if (file.size > MAX_IMAGE_BYTES) {
    throw ApiError.badRequest('IMAGE_TOO_LARGE', 'Imagem grande demais. Use uma de até 1,9 MB.');
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(data);
  if (!type) throw ApiError.badRequest('IMAGE_TYPE', 'Formato não suportado. Use JPEG, PNG ou WebP.');
  const id = newId();
  await c.env.DB.prepare('INSERT INTO images (id, user_id, content_type, size, data, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, userId, type, data.length, data, nowIso()).run();
  return id;
}

export async function deleteImage(db: D1Database, userId: string, id: string) {
  await db.prepare('DELETE FROM images WHERE id = ? AND user_id = ?').bind(id, userId).run();
}

export function registerImageRoutes(app: Hono<{ Bindings: Env; Variables: { userId: string } }>) {
  app.use('/api/images/*', requireAuth);
  app.get('/api/images/:id', async (c) => {
    const row = await c.env.DB.prepare('SELECT content_type, data FROM images WHERE id = ? AND user_id = ?')
      .bind(pathId(c), c.get('userId')).first<{ content_type: string; data: ArrayBuffer | number[] }>();
    if (!row) throw ApiError.notFound('IMAGE_NOT_FOUND', 'Imagem não encontrada.');
    const bytes = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : new Uint8Array(row.data);
    return new Response(bytes, {
      headers: { 'Content-Type': row.content_type, 'Cache-Control': 'private, max-age=86400' },
    });
  });
}
