import { Router } from 'express';
import { addExpense, listExpenses, getExpense, deleteExpense } from '../controllers/expenseController.js';

const router = Router({ mergeParams: true });

router.post('/', addExpense);
router.get('/', listExpenses);
router.get('/:expenseId', getExpense);
router.delete('/:expenseId', deleteExpense);

export default router;