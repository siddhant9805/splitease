import { Router } from 'express';
import {
  createRecurring, listRecurring, setRecurringActive, deleteRecurring,
} from '../controllers/recurringController.js';

const router = Router({ mergeParams: true });

router.post('/', createRecurring);
router.get('/', listRecurring);
router.patch('/:rid', setRecurringActive);
router.delete('/:rid', deleteRecurring);

export default router;