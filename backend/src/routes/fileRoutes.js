import { Router } from 'express';
import {
  confirmUpload,
  deleteFile,
  getDownloadUrl,
  listFiles,
  presignUpload,
} from '../controllers/fileController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// All file management routes require an authenticated user
router.use(requireAuth);

router.get('/', listFiles);
router.post('/presign-upload', presignUpload);
router.post('/:fileId/confirm', confirmUpload);
router.get('/:fileId/download', getDownloadUrl);
router.delete('/:fileId', deleteFile);

export default router;
