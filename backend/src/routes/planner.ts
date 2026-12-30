import type { FastifyInstance } from 'fastify';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { route, zIdParams } from '../lib/http.js';
import { prisma } from '../lib/prisma.js';
import { AppError, E } from '../lib/errors.js';
import { env } from '../env.js';
import type { AuthUser } from '../services/tokens.js';

/* ============================================================
   Instagram feed planner (dua-pilates.com/planner-admin)
   ------------------------------------------------------------
   Private to the accounts in PLANNER_USER_IDS (an admin who is not
   listed gets 403 on every route; an empty list closes it to all).
   Images are kept in the database: the original exactly as uploaded,
   and a small preview the browser makes. Crop and position only
   change how the cover sits in the grid, never the file.
   Instagram: the official Instagram API (Instagram Login); the access
   token is pasted once, checked against Instagram, and stored
   encrypted. Nothing is published to Instagram from here.
   ============================================================ */

const ADMIN = ['ADMIN'] as const;
const MAX_UPLOAD = 25 * 1024 * 1024;
const MAX_PREVIEW = 3 * 1024 * 1024;
const IG = 'https://graph.instagram.com';

export const plannerAllowed = (u: AuthUser | null) => {
  const ids = env.PLANNER_USER_IDS.split(',').map((s) => s.trim()).filter(Boolean);
  return !!u && u.role === 'ADMIN' && !u.readOnly && ids.includes(u.id);
};
const guard = (u: AuthUser) => {
  if (!plannerAllowed(u)) throw E.forbidden('The planner is private');
};

/** JPG, PNG or WebP, judged by the bytes, not the name. */
function sniff(b: Buffer): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

/** Width and height read from the file itself (JPEG SOF, PNG IHDR, WebP VP8/VP8L/VP8X). */
export function dims(b: Buffer): { width: number; height: number } | null {
  try {
    if (b[0] === 0x89 && b[1] === 0x50) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length - 9) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        const len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
        i += 2 + len;
      }
      return null;
    }
    if (b.subarray(8, 12).toString('ascii') === 'WEBP') {
      const kind = b.subarray(12, 16).toString('ascii');
      if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
      if (kind === 'VP8L') {
        const n = b.readUInt32LE(21);
        return { width: 1 + (n & 0x3fff), height: 1 + ((n >> 14) & 0x3fff) };
      }
      if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    }
  } catch {
    /* fall through */
  }
  return null;
}

/* ---------- the stored Instagram token, encrypted ---------- */
const key = () => createHash('sha256').update(`${env.JWT_SECRET}:planner-instagram`).digest();
function seal(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const out = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), out].map((b) => b.toString('base64')).join('.');
}
function unseal(v: string) {
  const [iv, tag, data] = v.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
const TOKEN_KEY = 'instagram';

async function igGet<T>(path: string, token: string): Promise<T> {
  const url = `${IG}${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!res.ok || body.error) throw new AppError(502, 'INSTAGRAM', body.error?.message ?? `Instagram answered ${res.status}`);
  return body;
}

/** The saved token, refreshed when it is more than a week old (long-lived tokens last 60 days). */
async function instagramToken() {
  const row = await prisma.plannerSecret.findUnique({ where: { key: TOKEN_KEY } });
  if (!row) return null;
  let token = unseal(row.value);
  if (Date.now() - row.updatedAt.getTime() > 7 * 86_400_000) {
    try {
      const r = await igGet<{ access_token: string }>('/refresh_access_token?grant_type=ig_refresh_token', token);
      token = r.access_token;
      await prisma.plannerSecret.update({ where: { key: TOKEN_KEY }, data: { value: seal(token) } });
    } catch {
      /* keep the old one; Instagram says when it has really expired */
    }
  }
  return { token, meta: (row.meta ?? {}) as { username?: string; userId?: string } };
}

/** Where a published post sits by default: newer first (its order can be changed by hand). */
const feedSlot = (d: Date) => -d.getTime() / 1000;

/* ---------- shapes sent to the page ---------- */
const postInclude = { items: { orderBy: { position: 'asc' }, include: { media: { select: { id: true, width: true, height: true, source: true } } } } } as const;
type PostRow = Awaited<ReturnType<typeof loadPost>>;
const loadPost = (id: string) => prisma.plannerPost.findUniqueOrThrow({ where: { id }, include: postInclude });
function postDto(p: NonNullable<PostRow>) {
  const items = p.items.map((i) => ({ mediaId: i.media.id, width: i.media.width, height: i.media.height }));
  return {
    id: p.id,
    type: p.type,
    status: p.status,
    category: p.category,
    caption: p.caption,
    notes: p.notes,
    plannedAt: p.plannedAt,
    publishedAt: p.publishedAt,
    position: p.position,
    coverMediaId: p.coverMediaId && items.some((i) => i.mediaId === p.coverMediaId) ? p.coverMediaId : (items[0]?.mediaId ?? null),
    crop: { x: p.cropX, y: p.cropY, zoom: p.cropZoom },
    instagram: p.igMediaId ? { id: p.igMediaId, permalink: p.igPermalink } : null,
    items,
    updatedAt: p.updatedAt,
  };
}

const zPatch = z.object({
  type: z.enum(['PHOTO', 'CAROUSEL', 'REEL']).optional(),
  status: z.enum(['DRAFT', 'READY', 'SCHEDULED', 'PUBLISHED']).optional(),
  category: z.enum(['PILATES', 'SPA', 'EDUCATIONAL', 'PROMOTIONS', 'LIFESTYLE']).nullable().optional(),
  caption: z.string().max(2200).optional(),
  notes: z.string().max(5000).optional(),
  plannedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  publishedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  coverMediaId: z.uuid().nullable().optional(),
  crop: z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), zoom: z.number().min(1).max(4) }).optional(),
});

export async function plannerRoutes(app: FastifyInstance) {
  // Raw image bodies, for the upload routes of this plugin only.
  app.addContentTypeParser(['application/octet-stream', 'image/jpeg', 'image/png', 'image/webp'], { parseAs: 'buffer', bodyLimit: MAX_UPLOAD }, (_req, body, done) => done(null, body));

  route(app, { method: 'GET', url: '/planner/session', access: [...ADMIN], summary: 'Is this account allowed into the planner', tags: ['planner'] }, async ({ user }) => {
    guard(user);
    const row = await prisma.plannerSecret.findUnique({ where: { key: TOKEN_KEY }, select: { meta: true, updatedAt: true } });
    const meta = (row?.meta ?? {}) as { username?: string };
    return { ok: true, instagram: { connected: !!row, username: meta.username ?? null, savedAt: row?.updatedAt ?? null } };
  });

  /* ---------- posts ---------- */
  route(app, { method: 'GET', url: '/planner/posts', access: [...ADMIN], summary: 'Every planned and published post', tags: ['planner'] }, async ({ user }) => {
    guard(user);
    const rows = await prisma.plannerPost.findMany({ include: postInclude });
    const planned = rows.filter((p) => p.status !== 'PUBLISHED').sort((a, b) => a.position - b.position || +b.createdAt - +a.createdAt);
    const published = rows.filter((p) => p.status === 'PUBLISHED').sort((a, b) => a.position - b.position || +(b.publishedAt ?? b.createdAt) - +(a.publishedAt ?? a.createdAt));
    return { planned: planned.map(postDto), published: published.map(postDto) };
  });

  route(
    app,
    {
      method: 'POST',
      url: '/planner/posts',
      access: [...ADMIN],
      summary: 'New posts from library images: one each, or one carousel of all',
      tags: ['planner'],
      body: z.object({ mediaIds: z.array(z.uuid()).min(1).max(20), carousel: z.boolean().default(false), status: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'), publishedAt: z.iso.datetime({ offset: true }).optional() }),
    },
    async ({ user, body }) => {
      guard(user);
      const found = await prisma.plannerMedia.count({ where: { id: { in: body.mediaIds } } });
      if (found !== new Set(body.mediaIds).size) throw E.notFound('Image');
      // New planned posts go to the top of the grid, as on Instagram.
      const top = await prisma.plannerPost.aggregate({ _min: { position: true }, where: { status: { not: 'PUBLISHED' } } });
      let pos = (top._min.position ?? 0) - body.mediaIds.length;
      const groups = body.carousel ? [body.mediaIds] : body.mediaIds.map((m) => [m]);
      const ids: string[] = [];
      const pubAt = body.publishedAt ? new Date(body.publishedAt) : new Date();
      // Published by hand: in the order chosen, first on top, all at that date.
      let feedPos = feedSlot(pubAt) - groups.length * 0.001;
      for (const g of groups) {
        const p = await prisma.plannerPost.create({
          data: {
            type: g.length > 1 ? 'CAROUSEL' : 'PHOTO',
            status: body.status,
            publishedAt: body.status === 'PUBLISHED' ? pubAt : null,
            position: body.status === 'PUBLISHED' ? (feedPos += 0.001) : pos++,
            items: { create: g.map((mediaId, i) => ({ mediaId, position: i })) },
          },
        });
        ids.push(p.id);
      }
      return { posts: await Promise.all(ids.map(async (id) => postDto(await loadPost(id)))) };
    },
  );

  route(app, { method: 'PATCH', url: '/planner/posts/:id', access: [...ADMIN], summary: 'Change a post', tags: ['planner'], params: zIdParams, body: zPatch }, async ({ user, params, body }) => {
    guard(user);
    const before = await prisma.plannerPost.findUnique({ where: { id: params.id } });
    if (!before) throw E.notFound('Post');
    const data: Record<string, unknown> = {};
    for (const k of ['type', 'status', 'category', 'caption', 'notes', 'coverMediaId'] as const) if (body[k] !== undefined) data[k] = body[k];
    if (body.plannedAt !== undefined) data.plannedAt = body.plannedAt ? new Date(body.plannedAt) : null;
    if (body.publishedAt !== undefined) data.publishedAt = body.publishedAt ? new Date(body.publishedAt) : null;
    if (body.crop) Object.assign(data, { cropX: body.crop.x, cropY: body.crop.y, cropZoom: body.crop.zoom });
    // Published: it leaves the plan and joins the feed, dated when it went out.
    if (body.status === 'PUBLISHED' && before.status !== 'PUBLISHED' && body.publishedAt === undefined) data.publishedAt = before.plannedAt && before.plannedAt < new Date() ? before.plannedAt : new Date();
    // A new or changed publish date puts it back in date order in the feed.
    if (data.publishedAt instanceof Date && (before.status === 'PUBLISHED' || body.status === 'PUBLISHED')) data.position = feedSlot(data.publishedAt);
    // Back into the plan: on top of the grid.
    if (body.status && body.status !== 'PUBLISHED' && before.status === 'PUBLISHED') {
      const top = await prisma.plannerPost.aggregate({ _min: { position: true }, where: { status: { not: 'PUBLISHED' } } });
      data.position = (top._min.position ?? 0) - 1;
      data.publishedAt = null;
    }
    await prisma.plannerPost.update({ where: { id: params.id }, data });
    return postDto(await loadPost(params.id));
  });

  route(
    app,
    { method: 'PUT', url: '/planner/posts/:id/items', access: [...ADMIN], summary: "Set a post's images (replace, add to a carousel, reorder)", tags: ['planner'], params: zIdParams, body: z.object({ mediaIds: z.array(z.uuid()).min(1).max(20) }) },
    async ({ user, params, body }) => {
      guard(user);
      if (!(await prisma.plannerPost.findUnique({ where: { id: params.id } }))) throw E.notFound('Post');
      if ((await prisma.plannerMedia.count({ where: { id: { in: body.mediaIds } } })) !== new Set(body.mediaIds).size) throw E.notFound('Image');
      await prisma.$transaction([
        prisma.plannerPostItem.deleteMany({ where: { postId: params.id } }),
        prisma.plannerPostItem.createMany({ data: body.mediaIds.map((mediaId, i) => ({ postId: params.id, mediaId, position: i })) }),
      ]);
      return postDto(await loadPost(params.id));
    },
  );

  route(
    app,
    {
      method: 'POST',
      url: '/planner/posts/reorder',
      access: [...ADMIN],
      summary: 'Planned (or published) posts in their new order, top-left first',
      tags: ['planner'],
      body: z.object({ ids: z.array(z.uuid()).max(1000), list: z.enum(['planned', 'published']).default('planned') }),
    },
    async ({ user, body }) => {
      guard(user);
      if (body.list === 'planned') {
        await prisma.$transaction(body.ids.map((id, i) => prisma.plannerPost.updateMany({ where: { id, status: { not: 'PUBLISHED' } }, data: { position: i } })));
        return { ok: true };
      }
      // Published: the same places, in the new order, so posts added later still land by date.
      const rows = await prisma.plannerPost.findMany({ where: { id: { in: body.ids }, status: 'PUBLISHED' }, select: { id: true, position: true } });
      const known = new Set(rows.map((r) => r.id));
      const ids = body.ids.filter((id) => known.has(id));
      const slots = rows.map((r) => r.position).sort((a, b) => a - b);
      for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 0.0001;
      await prisma.$transaction(ids.map((id, i) => prisma.plannerPost.update({ where: { id }, data: { position: slots[i] } })));
      return { ok: true };
    },
  );

  route(app, { method: 'POST', url: '/planner/posts/:id/duplicate', access: [...ADMIN], summary: 'A copy of a post, as a draft, next to it', tags: ['planner'], params: zIdParams }, async ({ user, params }) => {
    guard(user);
    const p = await loadPost(params.id).catch(() => null);
    if (!p) throw E.notFound('Post');
    const copy = await prisma.plannerPost.create({
      data: {
        type: p.type,
        status: 'DRAFT',
        category: p.category,
        caption: p.caption,
        notes: p.notes,
        plannedAt: p.status === 'PUBLISHED' ? null : p.plannedAt,
        position: p.status === 'PUBLISHED' ? -1e6 : p.position + 0.5,
        coverMediaId: p.coverMediaId,
        cropX: p.cropX,
        cropY: p.cropY,
        cropZoom: p.cropZoom,
        items: { create: p.items.map((i) => ({ mediaId: i.mediaId, position: i.position })) },
      },
    });
    return postDto(await loadPost(copy.id));
  });

  route(app, { method: 'DELETE', url: '/planner/posts/:id', access: [...ADMIN], summary: 'Delete a post (its images stay in the library)', tags: ['planner'], params: zIdParams }, async ({ user, params }) => {
    guard(user);
    await prisma.plannerPost.delete({ where: { id: params.id } }).catch(() => {
      throw E.notFound('Post');
    });
    return { ok: true };
  });

  /* ---------- media library ---------- */
  route(app, { method: 'GET', url: '/planner/media', access: [...ADMIN], summary: 'Every image in the library', tags: ['planner'] }, async ({ user }) => {
    guard(user);
    const rows = await prisma.plannerMedia.findMany({
      select: { id: true, source: true, filename: true, mime: true, width: true, height: true, size: true, createdAt: true, _count: { select: { items: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(({ _count, ...m }) => ({ ...m, usedIn: _count.items }));
  });

  route(
    app,
    {
      method: 'POST',
      url: '/planner/media',
      access: [...ADMIN],
      summary: 'Upload one image (raw JPG, PNG or WebP body; name and size in the query)',
      tags: ['planner'],
      query: z.object({ filename: z.string().max(200).default('image'), width: z.coerce.number().int().min(1).max(20000).optional(), height: z.coerce.number().int().min(1).max(20000).optional() }),
    },
    async ({ user, query, req }) => {
      guard(user);
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || !buf.length) throw E.badRequest('NO_FILE', 'Send the image as the request body');
      const mime = sniff(buf);
      if (!mime) throw E.badRequest('NOT_AN_IMAGE', 'Only JPG, PNG and WebP images');
      const d = dims(buf) ?? { width: query.width ?? 1080, height: query.height ?? 1350 };
      const m = await prisma.plannerMedia.create({
        data: { filename: query.filename, mime, width: d.width, height: d.height, size: buf.length, original: new Uint8Array(buf) },
        select: { id: true, mime: true, width: true, height: true, size: true, filename: true, createdAt: true, source: true },
      });
      return { ...m, usedIn: 0 };
    },
  );

  route(app, { method: 'PUT', url: '/planner/media/:id/preview', access: [...ADMIN], summary: 'The small preview the browser made of an upload', tags: ['planner'], params: zIdParams }, async ({ user, params, req }) => {
    guard(user);
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length || buf.length > MAX_PREVIEW) throw E.badRequest('BAD_PREVIEW', 'Preview missing or too large');
    const mime = sniff(buf);
    if (!mime) throw E.badRequest('NOT_AN_IMAGE', 'Only JPG, PNG and WebP images');
    await prisma.plannerMedia.update({ where: { id: params.id }, data: { preview: new Uint8Array(buf), previewMime: mime } }).catch(() => {
      throw E.notFound('Image');
    });
    return { ok: true };
  });

  route(
    app,
    {
      method: 'GET',
      url: '/planner/media/:id/:variant',
      access: [...ADMIN],
      summary: 'The image: its preview, or the original file',
      tags: ['planner'],
      params: z.object({ id: z.uuid(), variant: z.enum(['preview', 'original']) }),
      rateLimit: { max: 3000, timeWindow: '1 minute' },
    },
    async ({ user, params, reply }) => {
      guard(user);
      const m = await prisma.plannerMedia.findUnique({
        where: { id: params.id },
        select: params.variant === 'original' ? { original: true, mime: true, filename: true } : { preview: true, previewMime: true, original: true, mime: true, filename: true },
      });
      if (!m) throw E.notFound('Image');
      const usePreview = params.variant === 'preview' && 'preview' in m && m.preview;
      const bytes = Buffer.from((usePreview ? m.preview : m.original) as Uint8Array);
      reply.header('Content-Type', usePreview ? (m as { previewMime: string }).previewMime : m.mime);
      reply.header('Cache-Control', 'private, max-age=604800');
      if (params.variant === 'original') reply.header('Content-Disposition', `attachment; filename="${m.filename.replace(/[^\w.\- ]/g, '_')}"`);
      return reply.send(bytes);
    },
  );

  route(app, { method: 'DELETE', url: '/planner/media/:id', access: [...ADMIN], summary: 'Delete an image no post uses', tags: ['planner'], params: zIdParams }, async ({ user, params }) => {
    guard(user);
    const used = await prisma.plannerPostItem.count({ where: { mediaId: params.id } });
    if (used) throw E.conflict('IN_USE', 'A post still uses this image');
    await prisma.plannerMedia.delete({ where: { id: params.id } }).catch(() => {
      throw E.notFound('Image');
    });
    return { ok: true };
  });

  /* ---------- Instagram (official API, Instagram Login) ---------- */
  route(
    app,
    { method: 'POST', url: '/planner/instagram/token', access: [...ADMIN], summary: 'Save an Instagram access token after checking it with Instagram', tags: ['planner'], body: z.object({ token: z.string().trim().min(20).max(2000) }) },
    async ({ user, body }) => {
      guard(user);
      // A short-lived token is swapped for a long-lived one when Instagram allows it; a long-lived one stays as it is.
      const me = await igGet<{ user_id?: string; id?: string; username?: string }>('/me?fields=user_id,username', body.token);
      const meta = { username: me.username ?? null, userId: me.user_id ?? me.id ?? null };
      await prisma.plannerSecret.upsert({ where: { key: TOKEN_KEY }, update: { value: seal(body.token), meta }, create: { key: TOKEN_KEY, value: seal(body.token), meta } });
      return { connected: true, username: meta.username };
    },
  );

  route(app, { method: 'DELETE', url: '/planner/instagram/token', access: [...ADMIN], summary: 'Forget the Instagram token', tags: ['planner'] }, async ({ user }) => {
    guard(user);
    await prisma.plannerSecret.deleteMany({ where: { key: TOKEN_KEY } });
    return { connected: false };
  });

  route(app, { method: 'POST', url: '/planner/instagram/import', access: [...ADMIN], summary: 'Bring in the published posts from Instagram (new ones only)', tags: ['planner'], body: z.object({ limit: z.number().int().min(1).max(200).default(60) }) }, async ({ user, body }) => {
    guard(user);
    const saved = await instagramToken();
    if (!saved) throw E.conflict('INSTAGRAM_NOT_CONNECTED', 'Connect Instagram first');
    type Child = { id: string; media_type: string; media_url?: string; thumbnail_url?: string };
    type Item = Child & { caption?: string; permalink?: string; timestamp: string; children?: { data: Child[] } };
    const fields = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{id,media_type,media_url,thumbnail_url}';
    const list: Item[] = [];
    let next: string | null = `/me/media?fields=${encodeURIComponent(fields)}&limit=50`;
    while (next && list.length < body.limit) {
      const page: { data: Item[]; paging?: { next?: string } } = await igGet(next, saved.token);
      list.push(...page.data);
      next = page.paging?.next ? page.paging.next.replace(IG, '').replace(/[?&]access_token=[^&]*/, '') : null;
    }
    const known = new Set((await prisma.plannerPost.findMany({ where: { igMediaId: { in: list.map((x) => x.id) } }, select: { igMediaId: true } })).map((p) => p.igMediaId));
    let added = 0;
    const failed: string[] = [];
    for (const it of list.slice(0, body.limit)) {
      if (known.has(it.id)) continue;
      const parts: Child[] = it.media_type === 'CAROUSEL_ALBUM' && it.children?.data.length ? it.children.data : [it];
      try {
        const mediaIds: string[] = [];
        for (const c of parts) {
          const url = c.media_type === 'VIDEO' ? c.thumbnail_url : c.media_url;
          if (!url) continue;
          const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
          if (!res.ok) throw new Error(`image ${res.status}`);
          const buf = Buffer.from(await res.arrayBuffer());
          const mime = sniff(buf);
          if (!mime) throw new Error('not an image');
          const d = dims(buf) ?? { width: 1080, height: 1350 };
          const m = await prisma.plannerMedia.create({ data: { source: 'INSTAGRAM', filename: `instagram-${c.id}`, mime, width: d.width, height: d.height, size: buf.length, original: new Uint8Array(buf) }, select: { id: true } });
          mediaIds.push(m.id);
        }
        if (!mediaIds.length) continue;
        await prisma.plannerPost.create({
          data: {
            type: it.media_type === 'CAROUSEL_ALBUM' ? 'CAROUSEL' : it.media_type === 'VIDEO' ? 'REEL' : 'PHOTO',
            status: 'PUBLISHED',
            caption: (it.caption ?? '').slice(0, 2200),
            publishedAt: new Date(it.timestamp),
            position: feedSlot(new Date(it.timestamp)),
            igMediaId: it.id,
            igPermalink: it.permalink ?? null,
            items: { create: mediaIds.map((mediaId, i) => ({ mediaId, position: i })) },
          },
        });
        added++;
      } catch {
        failed.push(it.id);
      }
    }
    return { found: list.length, added, skipped: list.length - added - failed.length, failed: failed.length };
  });
}
