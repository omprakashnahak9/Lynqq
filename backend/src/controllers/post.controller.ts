import type { Request, Response } from 'express';
import {
  addComment,
  createPost,
  deleteComment,
  deletePost,
  editComment,
  getPost,
  listComments,
  listPosts,
  sharePost,
  toggleBookmark,
  toggleLike,
  type PostImageFile,
  type PostVideoFile,
} from '../services/post.service.js';
import { sendData, sendNoContent } from '../utils/http.js';
import type {
  CreatePostInput,
  PostListQuery,
} from '../validators/post.validators.js';

export async function create(req: Request, res: Response): Promise<void> {
  const input = req.body as CreatePostInput;
  const files = req.files as
    | { images?: PostImageFile[]; videos?: PostVideoFile[] }
    | undefined;
  const post = await createPost(req.auth!.userId, input, {
    images: files?.images ?? [],
    videos: files?.videos ?? [],
  });
  sendData(res, { post }, 201);
}

export async function list(req: Request, res: Response): Promise<void> {
  const result = await listPosts(req.query as unknown as PostListQuery, req.auth!.userId);
  sendData(res, result);
}

export async function detail(req: Request, res: Response): Promise<void> {
  const post = await getPost(req.params.id!, req.auth!.userId);
  sendData(res, { post });
}

export async function like(req: Request, res: Response): Promise<void> {
  sendData(res, await toggleLike(req.params.id!, req.auth!.userId));
}

export async function bookmark(req: Request, res: Response): Promise<void> {
  sendData(res, await toggleBookmark(req.params.id!, req.auth!.userId));
}

export async function comment(req: Request, res: Response): Promise<void> {
  const created = await addComment(
    req.params.id!,
    req.auth!.userId,
    (req.body as { body: string }).body,
  );
  sendData(res, { comment: created }, 201);
}

export async function share(req: Request, res: Response): Promise<void> {
  sendData(res, await sharePost(req.params.id!, req.auth!.userId));
}

export async function comments(req: Request, res: Response): Promise<void> {
  const result = await listComments(req.params.id!, req.query as unknown as { before?: string; limit: number });
  sendData(res, result);
}

export async function updateComment(req: Request, res: Response): Promise<void> {
  const comment = await editComment(
    req.params.id!,
    req.params.commentId!,
    req.auth!.userId,
    (req.body as { body: string }).body,
  );
  sendData(res, { comment });
}

export async function removeComment(req: Request, res: Response): Promise<void> {
  await deleteComment(
    req.params.id!,
    req.params.commentId!,
    req.auth!.userId,
    req.user!.role,
  );
  sendNoContent(res);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await deletePost(req.params.id!, req.auth!.userId, req.user!.role);
  sendNoContent(res);
}
