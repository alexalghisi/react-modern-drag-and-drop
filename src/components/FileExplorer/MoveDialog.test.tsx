import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoveDialog } from "./MoveDialog";
import { useExplorerStore } from "@/store/explorerStore";
import { SEED_NODES } from "@/lib/seed";
import type { FileNode } from "@/types";

const documents = SEED_NODES.find((node) => node.id === "1") as FileNode;

beforeEach(() => {
  useExplorerStore.setState({ nodes: SEED_NODES, moveDestination: "root" });
});

describe("MoveDialog", () => {
  it("does not offer the moving folder or its subfolders as destinations", async () => {
    const user = userEvent.setup();
    render(<MoveDialog nodeIds={[documents.id]} primary={documents} />);

    await user.click(screen.getByTestId("select-move-destination"));

    const options = screen.getAllByRole("option").map((option) => option.textContent.trim());
    expect(options).toContain("Home (Root)");
    expect(options).toContain("Images");
    expect(options).not.toContain("Documents");
    expect(options).not.toContain("Work");
  });
});
