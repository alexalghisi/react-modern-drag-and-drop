import { describe, expect, it } from "vitest";
import { nearestSurvivingFolderId, removeNodes } from "./tree";
import type { FileNode } from "@/types";

const folder = (id: string, parentId: string | null): FileNode => ({
  id,
  name: id,
  type: "folder",
  parentId,
  order: 0,
  updatedAt: "2026-01-01",
});

const nodes = [folder("a", null), folder("b", "a"), folder("c", "b"), folder("d", "c")];

describe("nearestSurvivingFolderId", () => {
  it("keeps a folder that still exists", () => {
    expect(nearestSurvivingFolderId(nodes, removeNodes(nodes, ["d"]), "c")).toBe("c");
  });

  it("falls back to the closest remaining ancestor", () => {
    expect(nearestSurvivingFolderId(nodes, removeNodes(nodes, ["b"]), "d")).toBe("a");
  });

  it("falls back to the root when the whole chain is gone", () => {
    expect(nearestSurvivingFolderId(nodes, removeNodes(nodes, ["a"]), "d")).toBeNull();
  });

  it("leaves the root and unknown folders at the root", () => {
    expect(nearestSurvivingFolderId(nodes, nodes, null)).toBeNull();
    expect(nearestSurvivingFolderId(nodes, nodes, "missing")).toBeNull();
  });

  it("terminates on a malformed parent cycle", () => {
    const cyclic = [folder("x", "y"), folder("y", "x")];
    expect(nearestSurvivingFolderId(cyclic, [], "x")).toBeNull();
  });
});
