import { beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FileExplorer } from "./FileExplorer";
import { useExplorerStore } from "@/store/explorerStore";
import type { FileNode } from "@/types";

// Every row renders exactly one NodeIcon, so its calls count row renders. The
// fixture holds only files, which keeps the sidebar out of the tally.
const renderedIds = vi.hoisted((): string[] => []);
vi.mock("./NodeIcon", () => ({
  NodeIcon: ({ node }: { node: FileNode }) => {
    renderedIds.push(node.id);
    return null;
  },
}));

beforeEach(() => {
  useExplorerStore.setState({
    nodes: ["a", "b", "c", "d"].map((id, order) => ({
      id,
      name: id,
      type: "file",
      parentId: null,
      order,
      updatedAt: "2026-01-01",
    })),
    panes: [{ id: "p0", folderId: null }],
    selectedIds: new Set<string>(),
    lastClick: null,
    dialog: null,
  });
});

it("re-renders only the rows whose selection changed", async () => {
  const user = userEvent.setup();
  render(<FileExplorer />);

  await user.click(screen.getByTestId("row-file-a"));
  renderedIds.length = 0;
  await user.click(screen.getByTestId("row-file-b"));

  expect(new Set(renderedIds)).toEqual(new Set(["a", "b"]));
});

it("keeps the select-all toggle in step with individual rows", async () => {
  const user = userEvent.setup();
  render(<FileExplorer />);

  await user.click(screen.getByRole("button", { name: "Select all" }));
  expect(screen.getByRole("button", { name: "Deselect all" })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Deselect c" }));
  expect(screen.getByRole("button", { name: "Select all" })).toBeInTheDocument();
});

it("updates the batch count on every selected row", async () => {
  const user = userEvent.setup();
  render(<FileExplorer />);

  await user.click(screen.getByRole("button", { name: "Select a" }));
  await user.click(screen.getByRole("button", { name: "Select b" }));
  await user.click(screen.getByRole("button", { name: "Select c" }));
  await user.click(screen.getByRole("button", { name: "Actions for a" }));

  expect(await screen.findByRole("menuitem", { name: "Delete (3)" })).toBeInTheDocument();
});
