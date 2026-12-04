import { actions } from '../state/app-store.ts';

export {
  bridgeRunner, checkBridge, checkSyntax, sendLiveLldbCommand,
  startLiveLldb, stopLiveLldb, searchSystemHeaders,
} from './trace.ts';

export async function connectBridge(): Promise<void> {
  actions.setNativeAvailable(true);
}
