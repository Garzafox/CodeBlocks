/**
 * Composition root. This is the only file that creates adapters (see ADR 0005).
 */

import './app.css';
import { codegen } from '@codeblocks/core/compilation';
import {
  FflateProjectExporter,
  TscTypeService,
} from '@codeblocks/core/compilation/adapters';
import { IndexedDbRunHistory, WorkerRuntime } from '@codeblocks/core/execution/adapters';
import {
  BrowserFileDownloader,
  LocalStoragePreferenceStore,
  LocalStorageProjectStorage,
} from './editor/adapters';
import { mountEditor, type AppPorts } from './editor';

const ports: AppPorts = {
  codegen,
  typeService: new TscTypeService(),
  exporter: new FflateProjectExporter(),
  runtime: new WorkerRuntime(),
  history: new IndexedDbRunHistory(),
  storage: new LocalStorageProjectStorage(),
  downloader: new BrowserFileDownloader(),
  preferences: new LocalStoragePreferenceStore(),
};

mountEditor(document.getElementById('app')!, ports);
