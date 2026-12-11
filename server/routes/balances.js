import { Router } from 'express';
import { getBalances, getSimplifiedDebts } from '../controllers/balanceController.js';

const router = Router({ mergeParams: true });

router.get('/balances', getBalances);
router.get('/simplified-debts', getSimplifiedDebts);

export default router;