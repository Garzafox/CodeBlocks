// CodeBlocks run lifecycle: start, trace events, end, and run history.
//
// This file describes the design. It does not describe the TypeScript code.
//
// Parts of the system:
//   - The worker runs the program. It sends messages to the main thread in order (FIFO).
//   - The main thread owns the run. It ends the run on the first of these causes:
//     a "done" message, an "error" message, a worker failure, a timeout, or a cancel.
//   - When the run ends, the main thread stops the worker. Messages already sent still arrive.
//     The main thread must ignore them.
//   - The orchestrator saves each ended run in the history. The save can fail.
//
// Every action below is one atomic step. The checker tries all interleavings of
// the actions, so a cancel or a timeout can happen before, between or after the
// worker messages.

module lifecycle {
  type Msg = str  // "event" | "done" | "error"

  type HistoryRecord = { id: int, status: str }

  // Small limits keep the state space small.
  pure val RUNS: Set[int] = Set(0, 1, 2)
  pure val MAX_EVENTS: int = 3
  pure val MAX_HISTORY: int = 2  // The history keeps at most this number of runs.

  // "new" | "running" | "ok" | "error" | "cancelled" | "timeout"
  var status: int -> str
  // The number of times the main thread ended the run. It must be 0 or 1.
  var endCount: int -> int
  // The worker is alive until the main thread stops it.
  var workerAlive: int -> bool
  // True after the worker sent its "done" or "error" message.
  var workerFinished: int -> bool
  // Messages sent by the worker and not yet handled by the main thread.
  var channel: int -> List[Msg]
  // The trace events the listener received, and the number of events sent by the worker.
  var received: int -> int
  var sent: int -> int
  // The number of received events at the moment the run ended.
  var receivedAtEnd: int -> int
  // Run history, oldest first.
  var history: List[HistoryRecord]
  // Runs for which the save finished, or failed. A run is in at most one of the two sets.
  var saved: Set[int]
  var saveFailed: Set[int]
  // Runs that the user or the size limit removed from the history,
  // or that the user deleted from memory after a failed save.
  var removed: Set[int]
  // Runs whose save failed. The orchestrator keeps them in memory and shows a message.
  var kept: Set[int]

  pure def ended(s: str): bool = s != "new" and s != "running"

  val anyRunning: bool = RUNS.exists(r => status.get(r) == "running")

  // ---------------------------------------------------------------------------
  // Main thread
  // ---------------------------------------------------------------------------

  // Start a run. The UI starts a run only if no other run is active.
  action startRun(r: int): bool = all {
    status.get(r) == "new",
    not(anyRunning),
    status' = status.set(r, "running"),
    workerAlive' = workerAlive.set(r, true),
    endCount' = endCount,
    workerFinished' = workerFinished,
    channel' = channel,
    received' = received,
    sent' = sent,
    receivedAtEnd' = receivedAtEnd,
    history' = history,
    saved' = saved,
    saveFailed' = saveFailed,
    kept' = kept,
    removed' = removed,
  }

  // The one place where a run ends. Only a running run can end.
  // The worker stops. The count of received events is frozen.
  action endRun(r: int, finalStatus: str): bool = all {
    status.get(r) == "running",
    status' = status.set(r, finalStatus),
    endCount' = endCount.set(r, endCount.get(r) + 1),
    workerAlive' = workerAlive.set(r, false),
    receivedAtEnd' = receivedAtEnd.set(r, received.get(r)),
    workerFinished' = workerFinished,
    channel' = channel,
    received' = received,
    sent' = sent,
    history' = history,
    saved' = saved,
    saveFailed' = saveFailed,
    kept' = kept,
    removed' = removed,
  }

  // The user cancels the run.
  action cancel(r: int): bool = endRun(r, "cancelled")

  // The timer fires.
  action timeout(r: int): bool = endRun(r, "timeout")

  // The worker fails outside the program code (a load error or an uncaught error).
  action workerFailure(r: int): bool = endRun(r, "error")

  // The main thread handles the first message of the channel.
  // A message for a run that already ended is dropped.
  action deliver(r: int): bool = {
    val msgs = channel.get(r)
    all {
      msgs.length() > 0,
      val msg = msgs.head()
      all {
        channel' = channel.set(r, msgs.tail()),
        if (status.get(r) != "running") all {
          // Late message: ignore it.
          status' = status,
          endCount' = endCount,
          workerAlive' = workerAlive,
          receivedAtEnd' = receivedAtEnd,
          received' = received,
        } else if (msg == "event") all {
          received' = received.set(r, received.get(r) + 1),
          status' = status,
          endCount' = endCount,
          workerAlive' = workerAlive,
          receivedAtEnd' = receivedAtEnd,
        } else all {
          status' = status.set(r, if (msg == "done") "ok" else "error"),
          endCount' = endCount.set(r, endCount.get(r) + 1),
          workerAlive' = workerAlive.set(r, false),
          receivedAtEnd' = receivedAtEnd.set(r, received.get(r)),
          received' = received,
        },
        workerFinished' = workerFinished,
        sent' = sent,
        history' = history,
        saved' = saved,
        saveFailed' = saveFailed,
        kept' = kept,
        removed' = removed,
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Worker
  // ---------------------------------------------------------------------------

  // The worker sends a trace event.
  action workerEvent(r: int): bool = all {
    workerAlive.get(r),
    not(workerFinished.get(r)),
    sent.get(r) < MAX_EVENTS,
    sent' = sent.set(r, sent.get(r) + 1),
    channel' = channel.set(r, channel.get(r).append("event")),
    status' = status,
    endCount' = endCount,
    workerAlive' = workerAlive,
    workerFinished' = workerFinished,
    received' = received,
    receivedAtEnd' = receivedAtEnd,
    history' = history,
    saved' = saved,
    saveFailed' = saveFailed,
    kept' = kept,
    removed' = removed,
  }

  // The worker sends its last message.
  action workerFinish(r: int, kind: Msg): bool = all {
    workerAlive.get(r),
    not(workerFinished.get(r)),
    workerFinished' = workerFinished.set(r, true),
    channel' = channel.set(r, channel.get(r).append(kind)),
    status' = status,
    endCount' = endCount,
    workerAlive' = workerAlive,
    sent' = sent,
    received' = received,
    receivedAtEnd' = receivedAtEnd,
    history' = history,
    saved' = saved,
    saveFailed' = saveFailed,
    kept' = kept,
    removed' = removed,
  }

  // ---------------------------------------------------------------------------
  // History
  // ---------------------------------------------------------------------------

  // The orchestrator saves an ended run, once. The oldest run leaves the history
  // when the history is full.
  action saveRun(r: int): bool = all {
    ended(status.get(r)),
    not(saved.contains(r)),
    not(saveFailed.contains(r)),
    val appended = history.append({ id: r, status: status.get(r) })
    all {
      history' = if (appended.length() > MAX_HISTORY) appended.tail() else appended,
      removed' = if (appended.length() > MAX_HISTORY) removed.union(Set(appended.head().id)) else removed,
    },
    saved' = saved.union(Set(r)),
    saveFailed' = saveFailed,
    kept' = kept,
    status' = status,
    endCount' = endCount,
    workerAlive' = workerAlive,
    workerFinished' = workerFinished,
    channel' = channel,
    received' = received,
    sent' = sent,
    receivedAtEnd' = receivedAtEnd,
  }

  // The save fails. The orchestrator shows a message and keeps the run in memory.
  // The run is not in the history.
  action saveFails(r: int): bool = all {
    ended(status.get(r)),
    not(saved.contains(r)),
    not(saveFailed.contains(r)),
    saveFailed' = saveFailed.union(Set(r)),
    kept' = kept.union(Set(r)),
    saved' = saved,
    status' = status,
    endCount' = endCount,
    workerAlive' = workerAlive,
    workerFinished' = workerFinished,
    channel' = channel,
    received' = received,
    sent' = sent,
    receivedAtEnd' = receivedAtEnd,
    history' = history,
    removed' = removed,
  }

  // The user deletes a run that is only in memory (its save failed).
  action discardKept(r: int): bool = all {
    kept.contains(r),
    kept' = kept.exclude(Set(r)),
    removed' = removed.union(Set(r)),
    status' = status,
    endCount' = endCount,
    workerAlive' = workerAlive,
    workerFinished' = workerFinished,
    channel' = channel,
    received' = received,
    sent' = sent,
    receivedAtEnd' = receivedAtEnd,
    history' = history,
    saved' = saved,
    saveFailed' = saveFailed,
  }

  // The user deletes a run from the history.
  action removeRun(r: int): bool = all {
    history.indices().exists(i => history[i].id == r),
    history' = history.select(rec => rec.id != r),
    removed' = removed.union(Set(r)),
    status' = status,
    endCount' = endCount,
    workerAlive' = workerAlive,
    workerFinished' = workerFinished,
    channel' = channel,
    received' = received,
    sent' = sent,
    receivedAtEnd' = receivedAtEnd,
    saved' = saved,
    saveFailed' = saveFailed,
    kept' = kept,
  }

  // ---------------------------------------------------------------------------
  // Invariants
  // ---------------------------------------------------------------------------

  // Each run ends with exactly one status: the end happens at most once,
  // and an ended run has been ended exactly once.
  val exactlyOneStatus: bool =
    RUNS.forall(r => and {
      endCount.get(r) <= 1,
      ended(status.get(r)) iff (endCount.get(r) == 1),
      Set("ok", "error", "cancelled", "timeout").contains(status.get(r)) or not(ended(status.get(r))),
    })

  // No trace event reaches the listener after the run ended.
  val noEventAfterEnd: bool =
    RUNS.forall(r => ended(status.get(r)) implies received.get(r) == receivedAtEnd.get(r))

  // The listener never receives more events than the worker sent.
  val noInventedEvents: bool =
    RUNS.forall(r => received.get(r) <= sent.get(r))

  // At most one run is active.
  val atMostOneRunning: bool =
    RUNS.filter(r => status.get(r) == "running").size() <= 1

  // The history contains each ended run at most once.
  val historyHasNoDuplicate: bool =
    history.indices().forall(i => history.indices().forall(j =>
      (history[i].id == history[j].id) implies i == j))

  // The history contains only ended runs, with their final status.
  val historyMatchesRuns: bool =
    history.indices().forall(i => and {
      ended(status.get(history[i].id)),
      history[i].status == status.get(history[i].id),
    })

  // Each saved run is in the history, unless something removed it.
  // A run never gets in the history if its save failed.
  val historyIsComplete: bool = and {
    RUNS.forall(r =>
      (saved.contains(r) and not(removed.contains(r))) iff
        history.indices().exists(i => history[i].id == r)),
    saved.intersect(saveFailed).size() == 0,
  }

  // Every ended run is saved, failed to save, or waiting for its save.
  // A run that did not end is never saved.
  val saveOnlyAfterEnd: bool =
    RUNS.forall(r => (saved.contains(r) or saveFailed.contains(r)) implies ended(status.get(r)))

  // A run whose save failed stays in memory, unless the user deleted it.
  // The code never drops a run without a trace.
  val failedSaveIsKept: bool =
    saveFailed.forall(r => kept.contains(r) or removed.contains(r))

  // Only a run whose save failed is kept in memory, and it is not in the history.
  val keptOnlyIfSaveFailed: bool = and {
    kept.subseteq(saveFailed),
    kept.forall(r => not(history.indices().exists(i => history[i].id == r))),
  }

  val allInvariants: bool = and {
    exactlyOneStatus,
    noEventAfterEnd,
    noInventedEvents,
    atMostOneRunning,
    historyHasNoDuplicate,
    historyMatchesRuns,
    historyIsComplete,
    saveOnlyAfterEnd,
    failedSaveIsKept,
    keptOnlyIfSaveFailed,
  }

  // ---------------------------------------------------------------------------
  // Coverage checks
  // ---------------------------------------------------------------------------

  // Use these as "invariants" to see that the search reaches the races.
  // A violation here is the expected result: it shows a reachable state.
  // A timeout or a cancel ends a run while a "done" message waits in the channel.
  val noLateDone: bool =
    not(RUNS.exists(r => (status.get(r) == "timeout" or status.get(r) == "cancelled")
      and channel.get(r).indices().exists(i => channel.get(r)[i] == "done")))
  // A run is kept in memory after a failed save.
  val noKeptRun: bool = kept.size() == 0
  // The channel holds a late event after the run ended.
  val noLateEvent: bool =
    not(RUNS.exists(r => ended(status.get(r)) and channel.get(r).indices().exists(i => channel.get(r)[i] == "event")))

  // ---------------------------------------------------------------------------
  // State machine
  // ---------------------------------------------------------------------------

  action init = all {
    status' = RUNS.mapBy(_ => "new"),
    endCount' = RUNS.mapBy(_ => 0),
    workerAlive' = RUNS.mapBy(_ => false),
    workerFinished' = RUNS.mapBy(_ => false),
    channel' = RUNS.mapBy(_ => List()),
    received' = RUNS.mapBy(_ => 0),
    sent' = RUNS.mapBy(_ => 0),
    receivedAtEnd' = RUNS.mapBy(_ => 0),
    history' = List(),
    saved' = Set(),
    saveFailed' = Set(),
    kept' = Set(),
    removed' = Set(),
  }

  action step = {
    nondet r = RUNS.oneOf()
    nondet kind = Set("done", "error").oneOf()
    any {
      startRun(r),
      cancel(r),
      timeout(r),
      workerFailure(r),
      deliver(r),
      workerEvent(r),
      workerFinish(r, kind),
      saveRun(r),
      saveFails(r),
      removeRun(r),
      discardKept(r),
    }
  }
}
