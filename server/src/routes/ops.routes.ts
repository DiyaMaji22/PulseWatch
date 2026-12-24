import { Router } from 'express';
import {
  deleteDeadLetter,
  listDeadLetters,
  queueOverview,
  retryDeadLetter
} from '../controllers/ops.controller.js';
import { opsAuth } from '../middlewares/ops-auth.middleware.js';

const router = Router();
router.use(opsAuth);
router.get('/queues', queueOverview);
router.get('/dead-letters', listDeadLetters);
router.post('/dead-letters/:id/retry', retryDeadLetter);
router.delete('/dead-letters/:id', deleteDeadLetter);
export default router;
