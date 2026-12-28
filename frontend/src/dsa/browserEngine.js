// Client-side DAG + Bidirectional BFS Kinship Engine (mirrors backend/src/.../dsa)
// Used when hosted statically (e.g. GitHub Pages) or when Browser-Local Private Mode is active.
// 100% of family data stays strictly inside browser localStorage — zero server calls.

const TREE_KEY = 'kingraph_local_tree_v1';
const PROJECTS_KEY = 'kingraph_local_projects_v1';
const MAX_AUTO_BACKUPS = 12;

function uuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readTreeStore() {
  try {
    const raw = localStorage.getItem(TREE_KEY);
    if (!raw) return { persons: [], edges: [] };
    const parsed = JSON.parse(raw);
    return {
      persons: Array.isArray(parsed.persons) ? parsed.persons : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
    };
  } catch {
    return { persons: [], edges: [] };
  }
}

function writeTreeStore(store) {
  localStorage.setItem(TREE_KEY, JSON.stringify(store));
}

function readProjectsStore() {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeProjectsStore(projects) {
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
}

// --- Graph Indexing ---
function buildGraph(store) {
  const personMap = new Map();
  const parents = new Map();
  const children = new Map();
  const spouses = new Map();
  const explicitSiblings = new Map();

  for (const p of store.persons) {
    personMap.set(p.id, p);
    parents.set(p.id, new Set());
    children.set(p.id, new Set());
    spouses.set(p.id, new Set());
    explicitSiblings.set(p.id, new Set());
  }

  for (const e of store.edges) {
    if (!personMap.has(e.sourceId) || !personMap.has(e.targetId)) continue;
    if (e.type === 'PARENT_OF') {
      children.get(e.sourceId).add(e.targetId);
      parents.get(e.targetId).add(e.sourceId);
    } else if (e.type === 'SPOUSE_OF') {
      spouses.get(e.sourceId).add(e.targetId);
      spouses.get(e.targetId).add(e.sourceId);
    } else if (e.type === 'SIBLING_OF') {
      explicitSiblings.get(e.sourceId).add(e.targetId);
      explicitSiblings.get(e.targetId).add(e.sourceId);
    }
  }

  return {
    persons: store.persons,
    edges: store.edges,
    personMap,
    parents,
    children,
    spouses,
    explicitSiblings,
    getSiblings(id) {
      const sibs = new Set(explicitSiblings.get(id) || []);
      for (const pid of parents.get(id) || []) {
        for (const c of children.get(pid) || []) {
          if (c !== id) sibs.add(c);
        }
      }
      return sibs;
    },
  };
}

function hasAncestor(g, candidateAncestorId, startId) {
  if (candidateAncestorId === startId) return true;
  const visited = new Set([startId]);
  const q = [startId];
  while (q.length > 0) {
    const cur = q.shift();
    for (const pid of g.parents.get(cur) || []) {
      if (pid === candidateAncestorId) return true;
      if (!visited.has(pid)) {
        visited.add(pid);
        q.push(pid);
      }
    }
  }
  return false;
}

function computeGenerations(g) {
  const gen = new Map();
  for (const p of g.persons) gen.set(p.id, 0);
  if (g.persons.length === 0) return { generations: gen, generationCount: 0 };

  // Bellman-Ford style longest path constraint relaxation on directed + spouse/sibling edges
  const maxIter = Math.max(4, g.persons.length * 2);
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (const p of g.persons) {
      const gCur = gen.get(p.id);
      for (const cid of g.children.get(p.id) || []) {
        if (gen.get(cid) < gCur + 1) {
          gen.set(cid, gCur + 1);
          changed = true;
        }
      }
      for (const spId of g.spouses.get(p.id) || []) {
        if (gen.get(spId) < gCur) {
          gen.set(spId, gCur);
          changed = true;
        }
      }
      for (const sibId of g.explicitSiblings.get(p.id) || []) {
        if (gen.get(sibId) < gCur) {
          gen.set(sibId, gCur);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  let minG = Infinity;
  let maxG = -Infinity;
  for (const v of gen.values()) {
    if (v < minG) minG = v;
    if (v > maxG) maxG = v;
  }
  for (const [k, v] of gen.entries()) {
    gen.set(k, v - minG);
  }
  return { generations: gen, generationCount: maxG - minG + 1 };
}

function buildSnapshot(store) {
  const g = buildGraph(store);
  const { generations, generationCount } = computeGenerations(g);

  // Order by generation, birthYear, fullName
  const byGen = new Map();
  for (const p of g.persons) {
    const lv = generations.get(p.id) ?? 0;
    if (!byGen.has(lv)) byGen.set(lv, []);
    byGen.get(lv).push(p);
  }

  const orderMap = new Map();
  for (const [, list] of byGen.entries()) {
    list.sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.fullName.localeCompare(b.fullName));
    list.forEach((p, idx) => orderMap.set(p.id, idx));
  }

  const personDtos = g.persons.map((p) => {
    const pParents = Array.from(g.parents.get(p.id) || []);
    let suggestedCoParentId = null;
    let suggestedCoParentName = null;
    if (pParents.length === 1) {
      const spSet = Array.from(g.spouses.get(pParents[0]) || []);
      if (spSet.length === 1) {
        const candidate = g.personMap.get(spSet[0]);
        if (candidate && candidate.id !== p.id) {
          suggestedCoParentId = candidate.id;
          suggestedCoParentName = candidate.fullName;
        }
      }
    }
    return {
      ...p,
      generation: generations.get(p.id) ?? 0,
      treeOrder: orderMap.get(p.id) ?? 0,
      suggestedCoParentId,
      suggestedCoParentName,
    };
  });

  personDtos.sort((a, b) => a.generation - b.generation || a.treeOrder - b.treeOrder || a.fullName.localeCompare(b.fullName));

  return {
    persons: personDtos,
    edges: store.edges,
    generationCount: g.persons.length === 0 ? 0 : generationCount,
  };
}

// --- Wright's Kinship & Consanguinity Helpers ---
function collectAncestors(g, startId) {
  const map = new Map([[startId, { distance: 0, childUsed: null }]]);
  const q = [startId];
  while (q.length > 0) {
    const cur = q.shift();
    const curDist = map.get(cur).distance;
    for (const pid of g.parents.get(cur) || []) {
      if (!map.has(pid)) {
        map.set(pid, { distance: curDist + 1, childUsed: cur });
        q.push(pid);
      }
    }
  }
  return map;
}

function enumerateUpwardPaths(g, cur, anc, remaining, visited, out, suffix) {
  if (cur === anc) {
    out.push([cur, ...suffix]);
    return;
  }
  if (remaining <= 0 || out.length >= 256) return;
  for (const pid of g.parents.get(cur) || []) {
    if (!visited.has(pid)) {
      visited.add(pid);
      enumerateUpwardPaths(g, pid, anc, remaining - 1, visited, out, [cur, ...suffix]);
      visited.delete(pid);
    }
  }
}

function roundPct(v) {
  return Math.round(v * 10000) / 10000;
}

function computeIndividualInbreeding(g, id, memo, stack) {
  if (memo.has(id)) return memo.get(id);
  if (stack.has(id)) return 0;
  const pList = Array.from(g.parents.get(id) || []);
  if (pList.length < 2) {
    memo.set(id, 0);
    return 0;
  }
  stack.add(id);
  const anc1 = collectAncestors(g, pList[0]);
  const anc2 = collectAncestors(g, pList[1]);
  const common = new Set([...anc1.keys()].filter((k) => anc2.has(k)));
  let f = 0;
  if (common.size > 0) {
    const w = computeWrightMetrics(g, pList[0], pList[1], common, memo, stack);
    f = w.offspringInbreedingPct / 100;
  }
  stack.delete(id);
  memo.set(id, f);
  return f;
}

function computeWrightMetrics(g, fromId, toId, commonAncestors, memo, stack = new Set()) {
  let r = 0;
  for (const ancId of commonAncestors) {
    const pathsA = [];
    const pathsB = [];
    enumerateUpwardPaths(g, fromId, ancId, 8, new Set([fromId]), pathsA, []);
    enumerateUpwardPaths(g, toId, ancId, 8, new Set([toId]), pathsB, []);
    const fAnc = computeIndividualInbreeding(g, ancId, memo, stack);
    for (const pa of pathsA) {
      const setA = new Set(pa.slice(1)); // exclude ancId
      for (const pb of pathsB) {
        let disjoint = true;
        for (let i = 1; i < pb.length; i++) {
          if (setA.has(pb[i])) {
            disjoint = false;
            break;
          }
        }
        if (disjoint) {
          const l1 = pa.length - 1;
          const l2 = pb.length - 1;
          r += Math.pow(0.5, l1 + l2) * (1 + fAnc);
        }
      }
    }
  }
  const fA = computeIndividualInbreeding(g, fromId, memo, stack);
  const fB = computeIndividualInbreeding(g, toId, memo, stack);
  const corrR = r / Math.sqrt((1 + fA) * (1 + fB));
  return {
    relatednessPct: roundPct(Math.min(1, corrR) * 100),
    offspringInbreedingPct: roundPct(Math.min(1, r / 2) * 100),
  };
}

function ordinal(n) {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

function removedSuffix(r) {
  if (r <= 0) return '';
  if (r === 1) return ' Once Removed';
  if (r === 2) return ' Twice Removed';
  return ` ${r}x Removed`;
}

function genderPick(gender, male, female, neutral) {
  if (gender === 'MALE') return male;
  if (gender === 'FEMALE') return female;
  return neutral;
}

function greatPrefix(times) {
  if (times <= 0) return '';
  if (times === 1) return 'Great-';
  return `${times}x Great-`;
}

function buildDirectAncestorPath(g, fromId, targetAncId, ancFrom) {
  const steps = [];
  const nodeIds = [];
  let cur = fromId;
  while (cur && cur !== targetAncId) {
    nodeIds.push(cur);
    let next = null;
    const curDist = ancFrom.get(cur)?.distance ?? 999;
    for (const p of g.parents.get(cur) || []) {
      if ((ancFrom.get(p)?.distance ?? 999) < curDist) {
        // Walk up toward targetAncId
        const pAncs = collectAncestors(g, p);
        if (pAncs.has(targetAncId)) {
          next = p;
          break;
        }
      }
    }
    if (!next) break;
    steps.push({
      fromId: cur,
      fromName: g.personMap.get(cur).fullName,
      toId: next,
      toName: g.personMap.get(next).fullName,
      direction: 'PARENT',
    });
    cur = next;
  }
  nodeIds.push(targetAncId);
  return { steps, nodeIds };
}

function buildDirectDescendantPath(g, fromId, toId, ancTo) {
  const up = buildDirectAncestorPath(g, toId, fromId, ancTo);
  const steps = [...up.steps].reverse().map((s) => ({
    fromId: s.toId,
    fromName: s.toName,
    toId: s.fromId,
    toName: s.fromName,
    direction: 'CHILD',
  }));
  const nodeIds = [...up.nodeIds].reverse();
  return { steps, nodeIds };
}

function detectLineageSide(g, fromId, lcaIds, u, v, steps) {
  if (u === 0 && v > 0) return 'DIRECT_DESCENDANT';
  if (v === 0 && u > 0) return 'DIRECT_ANCESTOR';
  if (!steps || steps.length === 0) return 'BILATERAL';
  const firstStep = steps[0];
  if (firstStep.direction !== 'PARENT') return 'BILATERAL';
  const firstParent = g.personMap.get(firstStep.toId);
  if (!firstParent) return 'BILATERAL';
  const parents = Array.from(g.parents.get(fromId) || []);
  if (parents.length > 1 && lcaIds.length > 1) return 'BILATERAL';
  if (firstParent.gender === 'MALE') return 'PATERNAL';
  if (firstParent.gender === 'FEMALE') return 'MATERNAL';
  return 'BILATERAL';
}

function findShortestPathBFS(g, startId, targetId) {
  const visited = new Set([startId]);
  const prev = new Map();
  const q = [startId];

  while (q.length > 0) {
    const cur = q.shift();
    if (cur === targetId) break;
    const neighbors = [];
    for (const p of g.parents.get(cur) || []) neighbors.push({ id: p, direction: 'PARENT' });
    for (const c of g.children.get(cur) || []) neighbors.push({ id: c, direction: 'CHILD' });
    for (const s of g.spouses.get(cur) || []) neighbors.push({ id: s, direction: 'SPOUSE' });
    for (const sib of g.getSiblings(cur)) neighbors.push({ id: sib, direction: 'SIBLING' });

    for (const nb of neighbors) {
      if (!visited.has(nb.id)) {
        visited.add(nb.id);
        prev.set(nb.id, { fromId: cur, direction: nb.direction });
        q.push(nb.id);
      }
    }
  }

  if (!visited.has(targetId)) return null;
  const steps = [];
  const nodeIds = [];
  let cur = targetId;
  while (cur !== startId) {
    nodeIds.push(cur);
    const p = prev.get(cur);
    steps.push({
      fromId: p.fromId,
      fromName: g.personMap.get(p.fromId).fullName,
      toId: cur,
      toName: g.personMap.get(cur).fullName,
      direction: p.direction,
    });
    cur = p.fromId;
  }
  nodeIds.push(startId);
  steps.reverse();
  nodeIds.reverse();
  return { steps, nodeIds };
}

function possessive(title) {
  return title.endsWith('s') ? `${title}'` : `${title}'s`;
}

function labelSingleStep(dir, targetGender) {
  switch (dir) {
    case 'PARENT': return genderPick(targetGender, 'Father', 'Mother', 'Parent');
    case 'CHILD': return genderPick(targetGender, 'Son', 'Daughter', 'Child');
    case 'SPOUSE': return genderPick(targetGender, 'Husband', 'Wife', 'Spouse');
    case 'SIBLING': return genderPick(targetGender, 'Brother', 'Sister', 'Sibling');
    default: return 'Relative';
  }
}

function classifyAffinityPath(g, from, to, steps) {
  const dirs = steps.map((s) => s.direction);
  const sig = dirs.join(',');
  const tg = to.gender;

  if (sig === 'SIBLING') {
    return { title: genderPick(tg, 'Brother', 'Sister', 'Sibling'), category: 'IMMEDIATE', lineage: 'Bilateral' };
  }
  if (sig === 'SPOUSE,PARENT') {
    return { title: genderPick(tg, 'Father-in-law', 'Mother-in-law', 'Parent-in-law'), category: 'IN_LAW', lineage: 'Affinity' };
  }
  if (sig === 'CHILD,SPOUSE') {
    return { title: genderPick(tg, 'Son-in-law', 'Daughter-in-law', 'Child-in-law'), category: 'IN_LAW', lineage: 'Affinity' };
  }
  if (sig === 'SPOUSE,SIBLING' || sig === 'SIBLING,SPOUSE' || sig === 'SPOUSE,PARENT,CHILD') {
    return { title: genderPick(tg, 'Brother-in-law', 'Sister-in-law', 'Sibling-in-law'), category: 'IN_LAW', lineage: 'Affinity' };
  }
  if (sig === 'PARENT,SPOUSE') {
    return { title: genderPick(tg, 'Step-father', 'Step-mother', 'Step-parent'), category: 'STEP_OR_AFFINITY', lineage: 'Step-Relation' };
  }
  if (sig === 'SPOUSE,CHILD') {
    return { title: genderPick(tg, 'Step-son', 'Step-daughter', 'Step-child'), category: 'STEP_OR_AFFINITY', lineage: 'Step-Relation' };
  }
  if (sig === 'CHILD,SPOUSE,PARENT') {
    return { title: genderPick(tg, 'Co-father-in-law', 'Co-mother-in-law', 'Co-parent-in-law'), category: 'IN_LAW', lineage: 'Affinity' };
  }

  // Compound reduction chunk by chunk
  let acc = '';
  let i = 0;
  while (i < steps.length) {
    const rest2 = i + 1 < steps.length ? `${steps[i].direction},${steps[i + 1].direction}` : '';
    let token = null;
    if (rest2 === 'SPOUSE,CHILD') {
      const endG = g.personMap.get(steps[i + 1].toId).gender;
      token = genderPick(endG, 'Step-son', 'Step-daughter', 'Step-child');
      i += 2;
    } else if (rest2 === 'PARENT,SPOUSE') {
      const endG = g.personMap.get(steps[i + 1].toId).gender;
      token = genderPick(endG, 'Step-father', 'Step-mother', 'Step-parent');
      i += 2;
    } else if (rest2 === 'SPOUSE,PARENT') {
      const endG = g.personMap.get(steps[i + 1].toId).gender;
      token = genderPick(endG, 'Father-in-law', 'Mother-in-law', 'Parent-in-law');
      i += 2;
    } else if (rest2 === 'CHILD,SPOUSE') {
      const endG = g.personMap.get(steps[i + 1].toId).gender;
      token = genderPick(endG, 'Son-in-law', 'Daughter-in-law', 'Child-in-law');
      i += 2;
    } else {
      const endG = g.personMap.get(steps[i].toId).gender;
      token = labelSingleStep(steps[i].direction, endG);
      i += 1;
    }
    acc = acc ? `${possessive(acc)} ${token}` : token;
  }

  return {
    title: acc || `Extended Relative (${steps.length} hops)`,
    category: sig.includes('SPOUSE') ? 'STEP_OR_AFFINITY' : 'EXTENDED_BLOOD',
    lineage: 'Affinity',
  };
}

function analyzeInternal(g, fromId, toId, memo) {
  const from = g.personMap.get(fromId);
  const to = g.personMap.get(toId);
  if (!from || !to) throw new Error('Both people must exist in the family graph.');

  if (fromId === toId) {
    const selfF = computeIndividualInbreeding(g, fromId, memo, new Set());
    return {
      fromId,
      fromName: from.fullName,
      toId,
      toName: to.fullName,
      relationshipTitle: 'Self',
      category: 'SELF',
      hopDistance: 0,
      generationDelta: 0,
      cousinDegree: null,
      timesRemoved: null,
      consanguinityDegree: 0,
      geneticSimilarityPct: 100.0,
      offspringInbreedingPct: roundPct(selfF * 100),
      lineageSide: 'Self',
      commonAncestorIds: [],
      commonAncestorNames: [],
      path: [],
      highlightedNodeIds: [fromId],
      explanation: `${from.fullName} is the selected person.`,
    };
  }

  const ancFrom = collectAncestors(g, fromId);
  const ancTo = collectAncestors(g, toId);
  const commonAnc = [...ancFrom.keys()].filter((k) => ancTo.has(k));

  // Direct Spouse
  if ((g.spouses.get(fromId) || new Set()).has(toId)) {
    const title = genderPick(to.gender, 'Husband', 'Wife', 'Spouse');
    const step = { fromId, fromName: from.fullName, toId, toName: to.fullName, direction: 'SPOUSE' };
    const wright = commonAnc.length === 0 ? { relatednessPct: 0, offspringInbreedingPct: 0 } : computeWrightMetrics(g, fromId, toId, commonAnc, memo);
    return {
      fromId,
      fromName: from.fullName,
      toId,
      toName: to.fullName,
      relationshipTitle: title,
      category: 'IMMEDIATE',
      hopDistance: 1,
      generationDelta: 0,
      cousinDegree: null,
      timesRemoved: null,
      consanguinityDegree: null,
      geneticSimilarityPct: wright.relatednessPct,
      offspringInbreedingPct: wright.offspringInbreedingPct,
      lineageSide: commonAnc.length === 0 ? 'Affinity' : 'Consanguineous Spouse',
      commonAncestorIds: [],
      commonAncestorNames: [],
      path: [step],
      highlightedNodeIds: [fromId, toId],
      explanation: `${to.fullName} is ${from.fullName}'s ${title.toLowerCase()}.`,
    };
  }

  // Consanguineous (Shared Ancestor)
  if (commonAnc.length > 0) {
    let bestSum = Infinity;
    let lcas = [];
    for (const ancId of commonAnc) {
      const s = ancFrom.get(ancId).distance + ancTo.get(ancId).distance;
      if (s < bestSum) {
        bestSum = s;
        lcas = [ancId];
      } else if (s === bestSum) {
        lcas.push(ancId);
      }
    }

    const repLca = lcas[0];
    const u = ancFrom.get(repLca).distance;
    const v = ancTo.get(repLca).distance;
    const genDelta = v - u;
    const deg = u + v;

    let steps = [];
    let nodeIds = [];
    if (v === 0) {
      const d = buildDirectAncestorPath(g, fromId, toId, ancFrom);
      steps = d.steps;
      nodeIds = d.nodeIds;
    } else if (u === 0) {
      const d = buildDirectDescendantPath(g, fromId, toId, ancTo);
      steps = d.steps;
      nodeIds = d.nodeIds;
    } else {
      const up = buildDirectAncestorPath(g, fromId, repLca, ancFrom);
      const down = buildDirectDescendantPath(g, repLca, toId, ancTo);
      steps = [...up.steps, ...down.steps];
      nodeIds = [...up.nodeIds, ...down.nodeIds.slice(1)];
    }

    const wright = computeWrightMetrics(g, fromId, toId, commonAnc, memo);
    const lcaNames = lcas.map((id) => g.personMap.get(id)?.fullName).filter(Boolean);
    const lineage = detectLineageSide(g, fromId, lcas, u, v, steps);

    let title;
    let category;
    let cousinDegree = null;
    let timesRemoved = null;

    if (v === 0) {
      category = u === 1 ? 'IMMEDIATE' : 'ANCESTOR';
      if (u === 1) title = genderPick(to.gender, 'Father', 'Mother', 'Parent');
      else if (u === 2) title = genderPick(to.gender, 'Grandfather', 'Grandmother', 'Grandparent');
      else title = greatPrefix(u - 2) + genderPick(to.gender, 'Grandfather', 'Grandmother', 'Grandparent');
    } else if (u === 0) {
      category = v === 1 ? 'IMMEDIATE' : 'DESCENDANT';
      if (v === 1) title = genderPick(to.gender, 'Son', 'Daughter', 'Child');
      else if (v === 2) title = genderPick(to.gender, 'Grandson', 'Granddaughter', 'Grandchild');
      else title = greatPrefix(v - 2) + genderPick(to.gender, 'Grandson', 'Granddaughter', 'Grandchild');
    } else if (u === 1 && v === 1) {
      const isFull = (g.parents.get(fromId)?.size || 0) >= 2 && (g.parents.get(toId)?.size || 0) >= 2 && lcas.length >= 2;
      category = 'IMMEDIATE';
      const base = genderPick(to.gender, 'Brother', 'Sister', 'Sibling');
      title = isFull ? base : `Half-${base}`;
    } else if (u > 1 && v === 1) {
      category = 'EXTENDED_BLOOD';
      title = u === 2 ? genderPick(to.gender, 'Uncle', 'Aunt', 'Aunt/Uncle') : `${greatPrefix(u - 2)}${genderPick(to.gender, 'Uncle', 'Aunt', 'Aunt/Uncle')}`;
    } else if (u === 1 && v > 1) {
      category = 'EXTENDED_BLOOD';
      title = v === 2 ? genderPick(to.gender, 'Nephew', 'Niece', 'Niece/Nephew') : `${greatPrefix(v - 2)}${genderPick(to.gender, 'Nephew', 'Niece', 'Niece/Nephew')}`;
    } else {
      cousinDegree = Math.min(u, v) - 1;
      timesRemoved = Math.abs(u - v);
      category = cousinDegree === 1 && timesRemoved === 0 ? 'EXTENDED_BLOOD' : 'FAR_COUSIN';
      title = `${ordinal(cousinDegree)} Cousin${removedSuffix(timesRemoved)}`;
    }

    return {
      fromId,
      fromName: from.fullName,
      toId,
      toName: to.fullName,
      relationshipTitle: title,
      category,
      hopDistance: steps.length,
      generationDelta: genDelta,
      cousinDegree,
      timesRemoved,
      consanguinityDegree: deg,
      geneticSimilarityPct: wright.relatednessPct,
      offspringInbreedingPct: wright.offspringInbreedingPct,
      lineageSide: lineage,
      commonAncestorIds: lcas,
      commonAncestorNames: lcaNames,
      path: steps,
      highlightedNodeIds: nodeIds,
      explanation: `${to.fullName} is ${from.fullName}'s ${title} (${wright.relatednessPct}% shared DNA, degree ${deg}, via ${lcaNames.join(' & ')}).`,
    };
  }

  // Shortest Path BFS for Siblings / In-Laws / Step / Compound Affinity
  const bfs = findShortestPathBFS(g, fromId, toId);
  if (!bfs) {
    return {
      fromId,
      fromName: from.fullName,
      toId,
      toName: to.fullName,
      relationshipTitle: 'Unrelated',
      category: 'UNRELATED',
      hopDistance: -1,
      generationDelta: 0,
      cousinDegree: null,
      timesRemoved: null,
      consanguinityDegree: null,
      geneticSimilarityPct: 0,
      offspringInbreedingPct: 0,
      lineageSide: 'None',
      commonAncestorIds: [],
      commonAncestorNames: [],
      path: [],
      highlightedNodeIds: [],
      explanation: `${from.fullName} and ${to.fullName} have no connecting family path yet.`,
    };
  }

  const snap = computeGenerations(g).generations;
  const genDelta = (snap.get(toId) ?? 0) - (snap.get(fromId) ?? 0);
  const affinity = classifyAffinityPath(g, from, to, bfs.steps);
  return {
    fromId,
    fromName: from.fullName,
    toId,
    toName: to.fullName,
    relationshipTitle: affinity.title,
    category: affinity.category,
    hopDistance: bfs.steps.length,
    generationDelta: genDelta,
    cousinDegree: null,
    timesRemoved: null,
    consanguinityDegree: null,
    geneticSimilarityPct: 0,
    offspringInbreedingPct: 0,
    lineageSide: affinity.lineage,
    commonAncestorIds: [],
    commonAncestorNames: [],
    path: bfs.steps,
    highlightedNodeIds: bfs.nodeIds,
    explanation: `${to.fullName} is ${from.fullName}'s ${affinity.title} via ${bfs.steps.length} step(s).`,
  };
}

function createEdgeSafe(store, g, sourceId, targetId, type) {
  if (sourceId === targetId) throw new Error('Cannot link a person to themselves.');
  if (type === 'PARENT_OF' && hasAncestor(g, targetId, sourceId)) {
    throw new Error('Adding this parent-child link would create an impossible ancestor cycle.');
  }
  const dup = store.edges.some((e) => {
    if (e.type !== type) return false;
    if (type === 'PARENT_OF') return e.sourceId === sourceId && e.targetId === targetId;
    return (
      (e.sourceId === sourceId && e.targetId === targetId) ||
      (e.sourceId === targetId && e.targetId === sourceId)
    );
  });
  if (!dup) {
    store.edges.push({ id: uuid(), sourceId, targetId, type });
  }
}

function autoBackup(store, reason) {
  if (store.persons.length === 0) return;
  const snap = buildSnapshot(store);
  const projects = readProjectsStore();
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  projects.unshift({
    id: uuid(),
    name: `Auto-Backup before ${reason} (${timeStr})`,
    description: `Automatic local snapshot (${store.persons.length} members)`,
    autoBackup: true,
    memberCount: store.persons.length,
    generationCount: snap.generationCount,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    snapshotJson: JSON.stringify({
      projectName: `Auto-Backup before ${reason}`,
      exportedAt: new Date().toISOString(),
      persons: store.persons,
      edges: store.edges,
    }),
  });
  const manual = projects.filter((p) => !p.autoBackup);
  const autos = projects.filter((p) => p.autoBackup).slice(0, MAX_AUTO_BACKUPS);
  writeProjectsStore([...manual, ...autos]);
}

function buildFictionalDemoStore() {
  const mk = (fullName, gender, birthYear, deathYear, notes) => ({
    id: uuid(),
    fullName,
    gender,
    birthYear,
    deathYear,
    notes,
  });
  const narayana = mk('Narayana Rao', 'MALE', 1912, 1989, 'Ancestral patriarch');
  const saraswati = mk('Saraswati Rao', 'FEMALE', 1916, 1995, 'Ancestral matriarch');
  const raghav = mk('Raghavendra Rao', 'MALE', 1938, 2016, 'Patriarch & civil engineer');
  const lakshmi = mk('Lakshmi Rao', 'FEMALE', 1942, 2020, 'Matriarch & classical musician');
  const devaki = mk('Devaki Devi', 'FEMALE', 1941, 2018, "Raghavendra's sister");
  const vikram = mk('Vikram Rao', 'MALE', 1964, null, 'Eldest son, architect');
  const ananya = mk('Ananya Menon', 'FEMALE', 1967, null, 'Pediatrician');
  const kavita = mk('Kavita Rao', 'FEMALE', 1968, null, 'Botanist');
  const suresh = mk('Suresh Iyer', 'MALE', 1965, null, 'Professor');
  const arjun = mk('Arjun Rao', 'MALE', 1972, null, 'Documentarian');
  const prakash = mk('Prakash Rao', 'MALE', 1966, null, "Devaki's son");
  const aarav = mk('Aarav Rao', 'MALE', 1994, null, 'Software architect');
  const diya = mk('Diya Kapoor', 'FEMALE', 1995, null, 'UX designer');
  const meera = mk('Meera Rao', 'FEMALE', 1997, null, 'Data scientist');
  const rohan = mk('Rohan Iyer', 'MALE', 1993, null, '1st cousin');
  const neha = mk('Neha Iyer', 'FEMALE', 1998, null, 'Journalist');
  const isha = mk('Isha Rao', 'FEMALE', 1996, null, '2nd cousin');

  const persons = [narayana, saraswati, raghav, lakshmi, devaki, vikram, ananya, kavita, suresh, arjun, prakash, aarav, diya, meera, rohan, neha, isha];
  const edges = [];
  const add = (a, b, type) => edges.push({ id: uuid(), sourceId: a.id, targetId: b.id, type });

  add(narayana, saraswati, 'SPOUSE_OF');
  add(narayana, raghav, 'PARENT_OF');
  add(saraswati, raghav, 'PARENT_OF');
  add(narayana, devaki, 'PARENT_OF');
  add(saraswati, devaki, 'PARENT_OF');
  add(raghav, lakshmi, 'SPOUSE_OF');
  add(raghav, vikram, 'PARENT_OF');
  add(lakshmi, vikram, 'PARENT_OF');
  add(vikram, ananya, 'SPOUSE_OF');
  add(raghav, kavita, 'PARENT_OF');
  add(lakshmi, kavita, 'PARENT_OF');
  add(kavita, suresh, 'SPOUSE_OF');
  add(raghav, arjun, 'PARENT_OF');
  add(lakshmi, arjun, 'PARENT_OF');
  add(devaki, prakash, 'PARENT_OF');
  add(vikram, aarav, 'PARENT_OF');
  add(ananya, aarav, 'PARENT_OF');
  add(aarav, diya, 'SPOUSE_OF');
  add(vikram, meera, 'PARENT_OF');
  add(ananya, meera, 'PARENT_OF');
  add(kavita, rohan, 'PARENT_OF');
  add(suresh, rohan, 'PARENT_OF');
  add(kavita, neha, 'PARENT_OF');
  add(suresh, neha, 'PARENT_OF');
  add(prakash, isha, 'PARENT_OF');

  return { persons, edges };
}

export const browserEngine = {
  getGraph() {
    return buildSnapshot(readTreeStore());
  },

  addPerson(req) {
    const store = readTreeStore();
    if (req.relationMode !== 'ROOT' && !req.anchorPersonId) {
      throw new Error('Please select an anchor family member when adding a relative.');
    }
    const g = buildGraph(store);
    const created = {
      id: uuid(),
      fullName: (req.fullName || '').trim(),
      gender: req.gender || 'OTHER',
      birthYear: req.birthYear ?? null,
      deathYear: req.deathYear ?? null,
      notes: req.notes || null,
    };
    if (!created.fullName) throw new Error('Full name is required.');
    store.persons.push(created);

    const anchorId = req.anchorPersonId;
    if (anchorId) {
      if (req.relationMode === 'CHILD_OF') {
        createEdgeSafe(store, g, anchorId, created.id, 'PARENT_OF');
        if (req.secondaryParentId && req.secondaryParentId !== anchorId) {
          createEdgeSafe(store, g, req.secondaryParentId, created.id, 'PARENT_OF');
        } else if (req.linkAnchorSpouseAsCoParent !== false) {
          const spList = Array.from(g.spouses.get(anchorId) || []);
          if (spList.length === 1) {
            createEdgeSafe(store, g, spList[0], created.id, 'PARENT_OF');
          }
        }
      } else if (req.relationMode === 'PARENT_OF') {
        const existingParents = Array.from(g.parents.get(anchorId) || []);
        if (existingParents.length >= 2) {
          throw new Error('This person already has 2 recorded parents.');
        }
        createEdgeSafe(store, g, created.id, anchorId, 'PARENT_OF');
        if (req.linkAsSpouseOfExistingParent && existingParents.length === 1) {
          createEdgeSafe(store, g, created.id, existingParents[0], 'SPOUSE_OF');
        }
        if (req.linkToSiblings) {
          for (const sibId of g.getSiblings(anchorId)) {
            if ((g.parents.get(sibId)?.size || 0) < 2) {
              createEdgeSafe(store, g, created.id, sibId, 'PARENT_OF');
            }
          }
        }
      } else if (req.relationMode === 'SPOUSE_OF') {
        createEdgeSafe(store, g, anchorId, created.id, 'SPOUSE_OF');
        if (req.linkAnchorSpouseAsCoParent !== false) {
          for (const cid of g.children.get(anchorId) || []) {
            if ((g.parents.get(cid)?.size || 0) === 1) {
              createEdgeSafe(store, g, created.id, cid, 'PARENT_OF');
            }
          }
        }
      } else if (req.relationMode === 'SIBLING_OF') {
        const anchorParents = Array.from(g.parents.get(anchorId) || []);
        if (anchorParents.length > 0) {
          for (const pid of anchorParents) createEdgeSafe(store, g, pid, created.id, 'PARENT_OF');
        } else {
          createEdgeSafe(store, g, anchorId, created.id, 'SIBLING_OF');
        }
      }
    }

    writeTreeStore(store);
    const snapshot = buildSnapshot(store);
    const createdDto = snapshot.persons.find((p) => p.id === created.id) || created;
    const nextGraph = buildGraph(store);
    const memo = new Map();
    const inferred = nextGraph.persons
      .filter((o) => o.id !== created.id)
      .map((o) => analyzeInternal(nextGraph, created.id, o.id, memo))
      .filter((r) => r.category !== 'UNRELATED');

    return {
      createdPerson: createdDto,
      inferredRelationships: inferred,
      graph: snapshot,
    };
  },

  updatePerson(id, req) {
    const store = readTreeStore();
    const target = store.persons.find((p) => p.id === id);
    if (!target) throw new Error('Person not found.');
    target.fullName = (req.fullName || target.fullName).trim();
    target.gender = req.gender || target.gender;
    target.birthYear = req.birthYear ?? null;
    target.deathYear = req.deathYear ?? null;
    target.notes = req.notes ?? null;
    writeTreeStore(store);
    return buildSnapshot(store);
  },

  deletePerson(id) {
    const store = readTreeStore();
    store.persons = store.persons.filter((p) => p.id !== id);
    store.edges = store.edges.filter((e) => e.sourceId !== id && e.targetId !== id);
    writeTreeStore(store);
    return buildSnapshot(store);
  },

  linkExisting(req) {
    const store = readTreeStore();
    const g = buildGraph(store);
    createEdgeSafe(store, g, req.sourceId, req.targetId, req.type);
    writeTreeStore(store);
    return buildSnapshot(store);
  },

  completeCoParents() {
    const store = readTreeStore();
    const g = buildGraph(store);
    for (const p of store.persons) {
      const pParents = Array.from(g.parents.get(p.id) || []);
      if (pParents.length === 1) {
        const spList = Array.from(g.spouses.get(pParents[0]) || []);
        if (spList.length === 1) {
          createEdgeSafe(store, g, spList[0], p.id, 'PARENT_OF');
        }
      }
    }
    writeTreeStore(store);
    return buildSnapshot(store);
  },

  deleteRelation(edgeId) {
    const store = readTreeStore();
    store.edges = store.edges.filter((e) => e.id !== edgeId);
    writeTreeStore(store);
    return buildSnapshot(store);
  },

  analyzeKinship(fromId, toId) {
    const g = buildGraph(readTreeStore());
    return analyzeInternal(g, fromId, toId, new Map());
  },

  discoverRelatives(personId) {
    const g = buildGraph(readTreeStore());
    if (!g.personMap.has(personId)) return [];
    const memo = new Map();
    const out = [];
    for (const other of g.persons) {
      if (other.id === personId) continue;
      const res = analyzeInternal(g, personId, other.id, memo);
      if (res.category !== 'UNRELATED') out.push(res);
    }
    out.sort((a, b) => a.hopDistance - b.hopDistance || a.relationshipTitle.localeCompare(b.relationshipTitle));
    return out;
  },

  resetDemo() {
    const prev = readTreeStore();
    autoBackup(prev, 'Reset Demo Tree');
    const demo = buildFictionalDemoStore();
    writeTreeStore(demo);
    return buildSnapshot(demo);
  },

  clearTree() {
    const prev = readTreeStore();
    autoBackup(prev, 'Clear Tree');
    const empty = { persons: [], edges: [] };
    writeTreeStore(empty);
    return buildSnapshot(empty);
  },

  listProjects() {
    return readProjectsStore().map(({ snapshotJson: _unused, ...summary }) => summary);
  },

  saveProject(req) {
    const store = readTreeStore();
    if (store.persons.length === 0) throw new Error('Cannot save an empty tree.');
    const snap = buildSnapshot(store);
    const projects = readProjectsStore();
    const now = new Date().toISOString();
    const payload = JSON.stringify({
      projectName: req.name,
      exportedAt: now,
      persons: store.persons,
      edges: store.edges,
    });
    let saved;
    if (req.overwriteProjectId) {
      const idx = projects.findIndex((p) => p.id === req.overwriteProjectId);
      if (idx >= 0) {
        projects[idx] = {
          ...projects[idx],
          name: req.name,
          description: req.description ?? null,
          memberCount: store.persons.length,
          generationCount: snap.generationCount,
          updatedAt: now,
          snapshotJson: payload,
        };
        saved = projects[idx];
      }
    }
    if (!saved) {
      saved = {
        id: uuid(),
        name: req.name,
        description: req.description ?? null,
        autoBackup: false,
        memberCount: store.persons.length,
        generationCount: snap.generationCount,
        createdAt: now,
        updatedAt: now,
        snapshotJson: payload,
      };
      projects.unshift(saved);
    }
    writeProjectsStore(projects);
    const { snapshotJson: _unused, ...summary } = saved;
    return summary;
  },

  loadProject(id) {
    const projects = readProjectsStore();
    const target = projects.find((p) => p.id === id);
    if (!target) throw new Error('Saved project not found.');
    const prev = readTreeStore();
    autoBackup(prev, `Load ${target.name}`);
    const parsed = JSON.parse(target.snapshotJson);
    const nextStore = {
      persons: parsed.persons || [],
      edges: parsed.edges || [],
    };
    writeTreeStore(nextStore);
    return buildSnapshot(nextStore);
  },

  deleteProject(id) {
    const projects = readProjectsStore().filter((p) => p.id !== id);
    writeProjectsStore(projects);
    return null;
  },

  exportTree(name) {
    const store = readTreeStore();
    return {
      projectName: name || 'KinGraph Family Tree',
      exportedAt: new Date().toISOString(),
      persons: store.persons,
      edges: store.edges,
    };
  },

  importTree(payload) {
    if (!payload || !Array.isArray(payload.persons) || !Array.isArray(payload.edges)) {
      throw new Error('Invalid KinGraph JSON backup format.');
    }
    const prev = readTreeStore();
    autoBackup(prev, 'Import JSON');
    const nextStore = {
      persons: payload.persons.map((p) => ({
        id: p.id || uuid(),
        fullName: p.fullName,
        gender: p.gender || 'OTHER',
        birthYear: p.birthYear ?? null,
        deathYear: p.deathYear ?? null,
        notes: p.notes ?? null,
      })),
      edges: payload.edges.map((e) => ({
        id: e.id || uuid(),
        sourceId: e.sourceId,
        targetId: e.targetId,
        type: e.type,
      })),
    };
    writeTreeStore(nextStore);
    return buildSnapshot(nextStore);
  },
};
