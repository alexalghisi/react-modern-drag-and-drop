import { describe, expect, it } from "vitest";
import { collectMandatoryHolderIds, partitionDeletable, subtreeHasMandatory } from "./tree";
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

const tree: FileNode[] = [
  node({ id: "docs", type: "folder" }),
  node({ id: "work", type: "folder", parentId: "docs" }),
  node({ id: "contract", parentId: "work", mandatory: true }),
  node({ id: "draft", parentId: "work" }),
  node({ id: "photos", type: "folder", order: 1 }),
  node({ id: "cat", parentId: "photos" }),
  node({ id: "readme", order: 2, mandatory: true }),
];

describe("collectMandatoryHolderIds", () => {
  it("returns every required file together with all of its ancestors", () => {
    expect(collectMandatoryHolderIds(tree)).toEqual(
      new Set(["contract", "work", "docs", "readme"]),
    );
  });

  it("is empty when no file is required", () => {
    expect(collectMandatoryHolderIds(tree.map((n) => ({ ...n, mandatory: undefined })))).toEqual(
      new Set(),
    );
  });

  it("ignores folders flagged as mandatory", () => {
    expect(collectMandatoryHolderIds([node({ id: "f", type: "folder", mandatory: true })])).toEqual(
      new Set(),
    );
  });

  it("terminates on malformed parent cycles", () => {
    const cyclic = [
      node({ id: "x", type: "folder", parentId: "y" }),
      node({ id: "y", type: "folder", parentId: "x" }),
      node({ id: "req", parentId: "x", mandatory: true }),
    ];
    expect(collectMandatoryHolderIds(cyclic)).toEqual(new Set(["req", "x", "y"]));
  });
});

describe("partitionDeletable on large selections", () => {
  it("agrees with subtreeHasMandatory for every node", () => {
    const ids = tree.map((n) => n.id);
    const { allowed, blocked } = partitionDeletable(tree, ids);
    expect(blocked).toEqual(ids.filter((id) => subtreeHasMandatory(tree, [id])));
    expect(allowed).toEqual(ids.filter((id) => !subtreeHasMandatory(tree, [id])));
  });

  it("stays linear for a wide folder selected in full", () => {
    const wide: FileNode[] = [node({ id: "root", type: "folder" })];
    for (let i = 0; i < 20_000; i++) {
      wide.push(node({ id: `f${String(i)}`, parentId: "root", order: i, mandatory: i === 0 }));
    }
    const ids = wide.map((n) => n.id);

    const start = performance.now();
    const { blocked } = partitionDeletable(wide, ids);
    const elapsed = performance.now() - start;

    expect(blocked).toEqual(["root", "f0"]);
    expect(elapsed).toBeLessThan(1000);
  });
});
