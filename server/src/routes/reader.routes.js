import { Router } from 'express';
import { createReaderController } from '../controllers/reader.controller.js';

/** Mounted at /api/chat/reader. Reading only: there is no POST, PATCH or DELETE here. */
export function createReaderRoutes(deps) {
  const r = Router();
  const reader = createReaderController(deps);
  r.get('/channels', reader.channels);
  r.get('/messages', reader.messages);
  r.get('/messages/:id/thread', reader.thread);
  return r;
}
