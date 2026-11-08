import { getActions, type AppActions } from '../../core/contracts';

/** Actions register at integration time — stay inert until then. */
export function act(): AppActions | null {
  try {
    return getActions();
  } catch {
    return null;
  }
}
