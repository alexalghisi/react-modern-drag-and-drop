import { describe, expect, it } from "vitest";
import { moveNodes, partitionMovable, wouldCreateCycle } from "./tree";
import type { FileNode } from "@/types";

function node(partial: Partial<FileNode> & { id: string }): FileNode {
  return {
    name: `node-${partial.id}`,
    type: "file",
    parentId: null,
    order: 0,
    updatedAt: "Jan 1, 2024",
    ...partial,
  };
}

const SIZE = 20_000;

/** A source folder holding SIZE files (the first one required) and an empty target. */
function wideTree(): { nodes: FileNode[]; fileIds: string[] } {
  const nodes: FileNode[] = [
    node({ id: "source", type: "folder" }),
    node({ id: "target", type: "folder", order: 1 }),
  ];
  const fileIds: string[] = [];
  for (let i = 0; i < SIZE; i++) {
    const id = `f${String(i)}`;
    fileIds.push(id);
    nodes.push(node({ id, parentId: "source", order: i, mandatory: i === 0 }));
  }
  return { nodes, fileIds };
}

/** A single chain of nested folders: d0 > d1 > ... */
function deepChain(depth: number): FileNode[] {
  const nodes: FileNode[] = [];
  for (let i = 0; i < depth; i++) {
    nodes.push(
      node({ id: `d${String(i)}`, type: "folder", parentId: i === 0 ? null : `d${String(i - 1)}` }),
    );
  }
  return nodes;
}

function timed<T>(run: () => T): { result: T; elapsed: number } {
  const start = performance.now();
  const result = run();
  return { result, elapsed: performance.now() - start };
}

describe("partitionMovable on large selections", () => {
  it("blocks only the required file and stays linear", () => {
    const { nodes, fileIds } = wideTree();

    const { result, elapsed } = timed(() => partitionMovable(nodes, fileIds, "target"));

    expect(result.blocked).toEqual(["f0"]);
    expect(result.allowed).toEqual(fileIds.slice(1));
    expect(elapsed).toBeLessThan(1000);
  });

  it("skips ids that are not in the tree", () => {
    const { nodes } = wideTree();
    expect(partitionMovable(nodes, ["missing", "f1"], "target")).toEqual({
      allowed: ["missing", "f1"],
      blocked: [],
    });
  });
});

describe("moveNodes on large selections", () => {
  it("appends every moved file to the target in selection order and stays linear", () => {
    const { nodes, fileIds } = wideTree();
    const moving = fileIds.slice(1).reverse();

    const { result, elapsed } = timed(() => moveNodes(nodes, moving, "target"));

    const moved = result.filter((n) => n.parentId === "target").sort((a, b) => a.order - b.order);
    expect(moved.map((n) => n.id)).toEqual(moving);
    expect(elapsed).toBeLessThan(1000);
  });

  it("ignores unknown ids mixed into the selection", () => {
    const { nodes } = wideTree();
    const result = moveNodes(nodes, ["missing", "f2"], "target");
    expect(result.find((n) => n.id === "f2")).toMatchObject({ parentId: "target", order: 0 });
    expect(result).toHaveLength(nodes.length);
  });
});

describe("wouldCreateCycle with many dragged ids", () => {
  const DEPTH = 2_000;
  const deepest = `d${String(DEPTH - 1)}`;

  it("finds the one ancestor at the end of a large selection", () => {
    const { nodes, fileIds } = wideTree();
    const merged = [...deepChain(DEPTH), ...nodes];

    const { result, elapsed } = timed(() => wouldCreateCycle(merged, [...fileIds, "d0"], deepest));

    expect(result).toBe(true);
    expect(elapsed).toBeLessThan(1000);
  });

  it("allows a large unrelated selection into a deep folder", () => {
    const { nodes, fileIds } = wideTree();
    const merged = [...deepChain(DEPTH), ...nodes];

    const { result, elapsed } = timed(() => wouldCreateCycle(merged, fileIds, deepest));

    expect(result).toBe(false);
    expect(elapsed).toBeLessThan(1000);
  });

  it("treats the target itself as a cycle and a root target as never cyclic", () => {
    const chain = deepChain(10);
    expect(wouldCreateCycle(chain, ["d5"], "d5")).toBe(true);
    expect(wouldCreateCycle(chain, ["d5"], null)).toBe(false);
  });
});
