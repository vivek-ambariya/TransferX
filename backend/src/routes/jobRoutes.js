import { Router } from 'express';
import { getJob, listJobs } from '../controllers/jobController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// All processing job endpoints require an authenticated user
router.use(requireAuth);

router.get('/', listJobs);
router.get('/:jobId', getJob);

export default router;
