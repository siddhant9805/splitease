import { Router } from 'express';
import {
  createSettlement, listSettlements, confirmSettlement, rejectSettlement,
} from '../controllers/settlementController.js';

const router = Router({ mergeParams: true });

router.post('/', createSettlement);
router.get('/', listSettlements);
router.patch('/:sid/confirm', confirmSettlement);
router.patch('/:sid/reject', rejectSettlement);

export default router;