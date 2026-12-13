import { Router } from 'express';
import { getSummary } from '../controllers/reportController.js';

const router = Router({ mergeParams: true });
router.get('/summary', getSummary);

export default router;