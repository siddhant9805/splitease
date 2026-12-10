import { Router } from 'express';
import requireAuth from '../middleware/auth.js';
import requireMember from '../middleware/groupMember.js';
import {
  createGroup, myGroups, getGroup, addMember, removeMember,
} from '../controllers/groupController.js';

const router = Router();
router.use(requireAuth);

router.post('/', createGroup);
router.get('/', myGroups);
router.get('/:id', requireMember, getGroup);
router.post('/:id/members', requireMember, addMember);
router.delete('/:id/members/:userId', requireMember, removeMember);

export default router;