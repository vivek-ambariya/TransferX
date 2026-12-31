import { Router } from 'express';
import {
  compressImages,
  compressPdf,
  compressVideo,
  getJob,
  listJobs,
} from '../controllers/jobController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// All processing job endpoints require an authenticated user
router.use(requireAuth);

router.get('/', listJobs);
router.get('/:jobId', getJob);
router.post('/compress-image', compressImages);
router.post('/compress-video', compressVideo);
router.post('/compress-pdf', compressPdf);

export default router;
