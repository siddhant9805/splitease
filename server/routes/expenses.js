import { Router } from 'express';
import {
    addExpense, updateExpense, listExpenses, getExpense, deleteExpense,
} from '../controllers/expenseController.js';

const router = Router({ mergeParams: true });

router.post('/', addExpense);
router.get('/', listExpenses);
router.get('/:expenseId', getExpense);
router.put('/:expenseId', updateExpense);
router.delete('/:expenseId', deleteExpense);

export default router;