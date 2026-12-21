import { describe, expect, it } from "vitest";
import { getMoveDestinations } from "./tree";
import type { FileNode } from "@/types";

function node(partial: Partial<FileNode> & { id: string }): FileNode {
  return {
    name: `node-${partial.id}`,
    type: "folder",
    parentId: null,
    order: 0,
    updatedAt: "Jan 1, 2024",
    ...partial,
  };
}

/**
 * root
 * ├── docs
 * │   ├── work
 * │   │   └── deep
 * │   └── notes.txt
 * ├── photos
 * └── readme.md
 */
const tree: FileNode[] = [
  node({ id: "docs" }),
  node({ id: "work", parentId: "docs" }),
  node({ id: "deep", parentId: "work" }),
  node({ id: "notes", type: "file", parentId: "docs" }),
  node({ id: "photos", order: 1 }),
  node({ id: "readme", type: "file", order: 2 }),
];

const ids = (nodes: FileNode[]) => nodes.map((n) => n.id);

describe("getMoveDestinations", () => {
  it("offers every folder when only files are moving", () => {
    expect(ids(getMoveDestinations(tree, ["notes", "readme"]))).toEqual([
      "docs",
      "work",
      "deep",
      "photos",
    ]);
  });

  it("hides a moving folder and everything nested inside it", () => {
    expect(ids(getMoveDestinations(tree, ["work"]))).toEqual(["docs", "photos"]);
  });

  it("hides the subtrees of every moving folder at once", () => {
    expect(ids(getMoveDestinations(tree, ["deep", "photos"]))).toEqual(["docs", "work"]);
  });

  it("ignores ids that are not in the tree", () => {
    expect(ids(getMoveDestinations(tree, ["missing"]))).toEqual([
      "docs",
      "work",
      "deep",
      "photos",
    ]);
  });

  it("terminates on a malformed parent cycle", () => {
    const cyclic = [
      node({ id: "x", parentId: "z" }),
      node({ id: "y", parentId: "x" }),
      node({ id: "z", parentId: "y" }),
      node({ id: "free" }),
    ];
    expect(ids(getMoveDestinations(cyclic, ["x"]))).toEqual(["free"]);
  });

  it("stays linear on a deep chain of folders", () => {
    const depth = 5_000;
    const chain = Array.from({ length: depth }, (_, i) =>
      node({ id: `f${String(i)}`, parentId: i === 0 ? null : `f${String(i - 1)}` }),
    );
    expect(getMoveDestinations(chain, [`f${String(depth / 2)}`])).toHaveLength(depth / 2);
  });
});
