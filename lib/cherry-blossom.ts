/**
 * Unweighted cherry forest: Grow-out, Grow-in and Augment from §2.1 of
 * Arkhipov & Kolmogorov, https://arxiv.org/html/2604.20351v1.
 * Restart after each augmentation; no weighted dual phase or metagraph is needed.
 * A matched edge is the plus parent, so only minus parents are stored separately.
 */
export function cherryBlossomMatching(graph: readonly (readonly number[])[]): number[] {
  const size = graph.length;
  const match = Array<number>(size).fill(-1);

  function augment(): boolean {
    const root = Array<number>(size).fill(-1);
    const minus = Array<number>(size).fill(-1);
    const plus = Array<boolean>(size).fill(false);
    const receptacle = graph.map((_, v) => v);
    const queue: number[] = [];
    for (let v = 0; v < size; v++) {
      if (match[v] !== -1) continue;
      root[v] = v;
      plus[v] = true;
      queue.push(v);
    }

    function plusPath(v: number, stop = -1): number[] {
      const path = [v];
      while (receptacle[v] !== stop && match[v] !== -1) {
        const m = match[v];
        path.push(m);
        v = minus[m];
        path.push(v);
      }
      return path;
    }

    // Walk only the tree edges between cherry blossoms to find their common receptacle.
    function parent(v: number): number {
      return match[v] === -1 ? -1 : receptacle[minus[match[v]]];
    }

    for (let i = 0; i < queue.length; i++) {
      const u = queue[i];
      for (const v of graph[u]) {
        if (v === match[u] || receptacle[u] === receptacle[v]) continue;
        if (root[v] === -1) {
          const m = match[v];
          root[m] = root[v] = root[u];
          minus[v] = u;
          plus[m] = true;
          queue.push(m);
        } else if (plus[v] && root[u] !== root[v]) {
          const path = [...plusPath(u).reverse(), ...plusPath(v)];
          for (let j = 0; j < path.length; j += 2) {
            match[path[j]] = path[j + 1];
            match[path[j + 1]] = path[j];
          }
          return true;
        } else if (plus[v]) {
          const ancestors = new Set<number>();
          for (let a = receptacle[u]; a !== -1; a = parent(a)) ancestors.add(a);
          let common = receptacle[v];
          while (!ancestors.has(common)) common = parent(common);

          const joined = new Set<number>();
          const branches = [[u, v], [v, u]].map(([from, cross]) => ({
            path: plusPath(from, common),
            cross,
          }));
          for (const { path, cross } of branches) {
            // The last vertex belongs to the receiving cherry; keep its parents.
            for (let j = 0; j < path.length - 1; j++) {
              const node = path[j];
              joined.add(receptacle[node]);
              if (j % 2 === 0) minus[node] = j === 0 ? cross : path[j - 1];
              if (!plus[node]) {
                plus[node] = true;
                queue.push(node);
              }
            }
          }
          for (let n = 0; n < size; n++) {
            if (joined.has(receptacle[n])) receptacle[n] = common;
          }
        }
      }
    }
    return false;
  }

  while (augment()) { /* each augmenting path adds one pair */ }
  return match;
}
