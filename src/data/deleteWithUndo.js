import { deleteTransaction, restoreTransaction } from './store.js';
import { toast } from '../components/Toast.jsx';

/** Delete an entry and offer Undo for 5 seconds. */
export function deleteWithUndo(tx) {
  const removed = deleteTransaction(tx.id);
  if (!removed) return;
  toast(`Deleted ${removed.merchant}`, true, { label: 'Undo', onClick: () => restoreTransaction(removed) });
}
