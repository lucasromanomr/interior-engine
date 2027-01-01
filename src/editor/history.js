export function createHistory() {
  const past = [];
  const future = [];

  function step(from, to, project) {
    if (!from.length) return;
    to.push(JSON.stringify(project));
    return from.pop();
  }

  return {
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    record(previous, project) {
      if (previous === JSON.stringify(project)) return false;
      past.push(previous);
      if (past.length > (project.predio ? 30 : 100)) past.shift();
      future.length = 0;
      return true;
    },
    undo: (project) => step(past, future, project),
    redo: (project) => step(future, past, project),
  };
}
