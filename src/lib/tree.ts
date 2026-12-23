import type { FileNode } from "@/types";

/**
 * Folders first, then by explicit order, then alphabetically. Used for every
 * rendered list so that the visual order and the persisted `order` agree.
 */
export function compareNodes(a: FileNode, b: FileNode): number {
  if (a.order !== b.order) return a.order - b.order;
  if (a.type === b.type) return a.name.localeCompare(b.name);
  return a.type === "folder" ? -1 : 1;
}

export function getChildren(nodes: FileNode[], parentId: string | null): FileNode[] {
  return nodes.filter((node) => node.parentId === parentId).sort(compareNodes);
}

export function getAllFolders(nodes: FileNode[]): FileNode[] {
  return nodes.filter((node) => node.type === "folder");
}

function indexById(nodes: FileNode[]): Map<string, FileNode> {
  return new Map(nodes.map((node) => [node.id, node]));
}

export function findNode(nodes: FileNode[], id: string | null): FileNode | undefined {
  if (id === null) return undefined;
  return nodes.find((node) => node.id === id);
}

/**
 * Walks from `folderId` up to the root, returning the path root-first.
 * Indexes nodes once and reverses at the end, so the cost is O(n + depth)
 * rather than a linear lookup and an array shift per level. Guards against
 * malformed data containing a parent cycle, which would otherwise hang the
 * render.
 */
export function getBreadcrumbs(nodes: FileNode[], folderId: string | null): FileNode[] {
  if (folderId === null) return [];

  const nodeById = indexById(nodes);
  const crumbs: FileNode[] = [];
  const seen = new Set<string>();
  let current: string | null = folderId;

  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const folder = nodeById.get(current);
    if (!folder) break;
    crumbs.push(folder);
    current = folder.parentId;
  }

  return crumbs.reverse();
}

/** True when `descendantId` sits anywhere beneath `ancestorId`. */
export function isDescendantOf(
  nodes: FileNode[],
  descendantId: string | null,
  ancestorId: string,
): boolean {
  const seen = new Set<string>();
  let current = descendantId;

  while (current !== null && !seen.has(current)) {
    if (current === ancestorId) return true;
    seen.add(current);
    current = findNode(nodes, current)?.parentId ?? null;
  }

  return false;
}

/**
 * A folder may not be dropped into itself or into any of its own descendants.
 * Returns true when the move must be rejected. The target's ancestor chain is
 * walked once, so the check is O(n + k) however many ids are dragged.
 */
export function wouldCreateCycle(
  nodes: FileNode[],
  draggedIds: string[],
  targetFolderId: string | null,
): boolean {
  if (targetFolderId === null || draggedIds.length === 0) return false;

  const parentById = new Map(nodes.map((node) => [node.id, node.parentId]));
  const chain = new Set<string>();
  let current: string | null = targetFolderId;

  while (current !== null && !chain.has(current)) {
    chain.add(current);
    current = parentById.get(current) ?? null;
  }

  return draggedIds.some((draggedId) => chain.has(draggedId));
}

/**
 * Drops ids whose ancestor is already part of the same selection. Moving a
 * folder already moves its children, so carrying both would double-apply.
 */
export function filterRedundantIds(nodes: FileNode[], ids: string[]): string[] {
  const selected = new Set(ids);
  const parentById = new Map(nodes.map((node) => [node.id, node.parentId]));

  return ids.filter((id) => {
    let parent = parentById.get(id) ?? null;
    const seen = new Set<string>();

    while (parent !== null && !seen.has(parent)) {
      if (selected.has(parent)) return false;
      seen.add(parent);
      parent = parentById.get(parent) ?? null;
    }

    return true;
  });
}

/** Every id in `ids` plus the full subtree underneath each of them. */
export function collectSubtreeIds(nodes: FileNode[], ids: string[]): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const node of nodes) {
    if (node.parentId === null) continue;
    const siblings = childrenByParent.get(node.parentId);
    if (siblings) siblings.push(node.id);
    else childrenByParent.set(node.parentId, [node.id]);
  }

  const result = new Set<string>(ids);
  const queue = [...ids];

  while (queue.length > 0) {
    const parentId = queue.pop();
    if (parentId === undefined) continue;
    for (const childId of childrenByParent.get(parentId) ?? []) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }

  return result;
}

/**
 * Folders a selection may be moved into: every folder except the moving ones
 * and anything nested beneath them. One subtree collection replaces a parent
 * walk per folder, keeping this O(n) for the move dialog.
 */
export function getMoveDestinations(nodes: FileNode[], ids: string[]): FileNode[] {
  const excluded = collectSubtreeIds(nodes, ids);
  return nodes.filter((node) => node.type === "folder" && !excluded.has(node.id));
}

/** Renumbers `order` densely from 0 following the given sequence. */
function applyOrder(nodes: FileNode[], sequence: FileNode[], parentId: string | null): FileNode[] {
  const orderById = new Map(sequence.map((node, index) => [node.id, index]));

  return nodes.map((node) => {
    const order = orderById.get(node.id);
    if (order === undefined) return node;
    return { ...node, parentId, order };
  });
}

/** Moves `draggedId` to `targetIndex` among its siblings. */
export function reorderWithinFolder(
  nodes: FileNode[],
  draggedId: string,
  targetIndex: number,
): FileNode[] {
  const dragged = findNode(nodes, draggedId);
  if (!dragged) return nodes;

  const siblings = getChildren(nodes, dragged.parentId).filter((node) => node.id !== draggedId);
  const index = Math.max(0, Math.min(targetIndex, siblings.length));
  siblings.splice(index, 0, dragged);

  return applyOrder(nodes, siblings, dragged.parentId);
}

/**
 * Reparents `ids` under `newParentId`, inserting at `index` (append when
 * omitted). Rejects moves that would detach a folder into its own subtree.
 */
export function moveNodes(
  nodes: FileNode[],
  ids: string[],
  newParentId: string | null,
  index?: number,
): FileNode[] {
  if (ids.length === 0) return nodes;
  if (wouldCreateCycle(nodes, ids, newParentId)) return nodes;

  const moving = filterRedundantIds(nodes, ids);
  const movingSet = new Set(moving);
  const nodeById = indexById(nodes);
  const movedNodes = moving
    .map((id) => nodeById.get(id))
    .filter((node): node is FileNode => node !== undefined);

  if (movedNodes.length === 0) return nodes;

  const remaining = getChildren(nodes, newParentId).filter((node) => !movingSet.has(node.id));
  const insertAt =
    index === undefined ? remaining.length : Math.max(0, Math.min(index, remaining.length));
  remaining.splice(insertAt, 0, ...movedNodes);

  return applyOrder(nodes, remaining, newParentId);
}

/** Removes `ids` together with everything nested beneath them. */
export function removeNodes(nodes: FileNode[], ids: string[]): FileNode[] {
  const doomed = collectSubtreeIds(nodes, ids);
  return nodes.filter((node) => !doomed.has(node.id));
}

/**
 * Where a pane showing `folderId` should land once `before` became `after`:
 * the folder itself if it survived, else its closest surviving ancestor, else
 * the root (`null`).
 */
export function nearestSurvivingFolderId(
  before: FileNode[],
  after: FileNode[],
  folderId: string | null,
): string | null {
  if (folderId === null) return null;

  const surviving = new Set(after.map((node) => node.id));
  const path = getBreadcrumbs(before, folderId);
  return path.findLast((folder) => surviving.has(folder.id))?.id ?? null;
}

export function renameNode(nodes: FileNode[], id: string, name: string): FileNode[] {
  return nodes.map((node) => (node.id === id ? { ...node, name } : node));
}

/** Next free `order` value inside `parentId`. */
export function nextOrder(nodes: FileNode[], parentId: string | null): number {
  // A single scan: spreading every sibling into Math.max overflows the call
  // stack once a folder holds more than ~100k children.
  let highest = Number.NEGATIVE_INFINITY;
  for (const node of nodes) {
    if (node.parentId === parentId && node.order > highest) highest = node.order;
  }
  return highest === Number.NEGATIVE_INFINITY ? 0 : highest + 1;
}

export function isMandatoryFile(node: FileNode | undefined): node is FileNode {
  return node !== undefined && node.type === "file" && node.mandatory === true;
}

/**
 * Ids of every required file plus every ancestor above it: exactly the nodes
 * whose deletion would take a required file with it. Built in one O(n) pass
 * so callers can answer "can this be deleted?" for many ids in O(1) each.
 */
export function collectMandatoryHolderIds(nodes: FileNode[]): Set<string> {
  const parentById = new Map(nodes.map((node) => [node.id, node.parentId]));
  const holders = new Set<string>();

  for (const node of nodes) {
    if (!isMandatoryFile(node)) continue;
    let current: string | null = node.id;
    // An id already present means its ancestors were added by an earlier walk
    // (or it closes a malformed cycle), so the walk can stop there.
    while (current !== null && !holders.has(current)) {
      holders.add(current);
      current = parentById.get(current) ?? null;
    }
  }

  return holders;
}

/** True when deleting `ids` would also remove a required file. */
export function subtreeHasMandatory(nodes: FileNode[], ids: string[]): boolean {
  const holders = collectMandatoryHolderIds(nodes);
  return ids.some((id) => holders.has(id));
}

/** Splits `ids` into those safe to delete and those guarding a required file. */
export function partitionDeletable(
  nodes: FileNode[],
  ids: string[],
): { allowed: string[]; blocked: string[] } {
  const holders = collectMandatoryHolderIds(nodes);
  const allowed: string[] = [];
  const blocked: string[] = [];

  for (const id of ids) {
    if (holders.has(id)) blocked.push(id);
    else allowed.push(id);
  }

  return { allowed, blocked };
}

/**
 * Required files may be reordered in place, but they cannot change parent.
 * Folders that merely *contain* required files are still free to move.
 */
export function partitionMovable(
  nodes: FileNode[],
  ids: string[],
  newParentId: string | null,
): { allowed: string[]; blocked: string[] } {
  const nodeById = indexById(nodes);
  const allowed: string[] = [];
  const blocked: string[] = [];

  for (const id of filterRedundantIds(nodes, ids)) {
    const current = nodeById.get(id);
    if (isMandatoryFile(current) && current.parentId !== newParentId) blocked.push(id);
    else allowed.push(id);
  }

  return { allowed, blocked };
}

export function setNodeMandatory(nodes: FileNode[], id: string, mandatory: boolean): FileNode[] {
  return nodes.map((node) => {
    if (node.id !== id || node.type !== "file") return node;
    return { ...node, mandatory: mandatory || undefined };
  });
}
