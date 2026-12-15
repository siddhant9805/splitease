import { Router } from 'express';
import {
  addExpense, updateExpense, listExpenses, getExpense, deleteExpense,
} from '../controllers/expenseController.js';
import {
  listComments, addComment, deleteComment, raiseDispute, resolveDispute,
} from '../controllers/commentController.js';

const router = Router({ mergeParams: true });

router.post('/', addExpense);
router.get('/', listExpenses);
router.get('/:expenseId', getExpense);
router.put('/:expenseId', updateExpense);
router.delete('/:expenseId', deleteExpense);

router.get('/:expenseId/comments', listComments);
router.post('/:expenseId/comments', addComment);
router.delete('/:expenseId/comments/:commentId', deleteComment);
router.post('/:expenseId/dispute', raiseDispute);
router.delete('/:expenseId/dispute', resolveDispute);

export default router;