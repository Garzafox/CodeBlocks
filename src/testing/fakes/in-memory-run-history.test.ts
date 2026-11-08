import { runHistoryContract } from '../contracts/run-history.contract';
import { InMemoryRunHistory } from './in-memory-run-history';

runHistoryContract('InMemoryRunHistory', () => new InMemoryRunHistory());
