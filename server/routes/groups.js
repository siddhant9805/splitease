import { Router } from 'express';
import requireAuth from '../middleware/auth.js';
import requireMember from '../middleware/groupMember.js';

import expenseRoutes from './expenses.js';
import balanceRoutes from './balances.js';
import settlementRoutes from './settlements.js';
import { getActivity } from '../controllers/activityController.js';
import reportRoutes from './reports.js';
import recurringRoutes from './recurring.js';
import { exportCsv } from '../controllers/exportController.js';
import {
  createGroup, myGroups, getGroup, addMember, removeMember, changeRole, deleteGroup,
} from '../controllers/groupController.js';

const router = Router();
router.use(requireAuth);
router.use('/:id/expenses', requireMember, expenseRoutes);
router.use('/:id', requireMember, balanceRoutes);
router.use('/:id/settlements', requireMember, settlementRoutes);
router.use('/:id/reports', requireMember, reportRoutes);
router.use('/:id/recurring', requireMember, recurringRoutes);

router.get('/:id/activity', requireMember, getActivity);
router.post('/', createGroup);
router.get('/', myGroups);
router.get('/:id/export', requireMember, exportCsv);
router.get('/:id', requireMember, getGroup);
router.delete('/:id', requireMember, deleteGroup);
router.post('/:id/members', requireMember, addMember);
router.patch('/:id/members/:userId', requireMember, changeRole);
router.delete('/:id/members/:userId', requireMember, removeMember);

export default router;