import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AboutCreator } from "@/components/AboutCreator";

describe("About the creator", () => {
  it("shows the inventor, village and best friend exactly as stated", () => {
    render(<AboutCreator open onClose={vi.fn()} />);

    expect(screen.getByText("Invented by Chiluveri Varshith")).toBeInTheDocument();
    expect(screen.getByText("From Gandhinagar Village")).toBeInTheDocument();
    expect(screen.getByText("Best Friend: Sushanth")).toBeInTheDocument();
  });

  it("closes from the close button", () => {
    const onClose = vi.fn();
    render(<AboutCreator open onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Close about section" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders nothing while closed", () => {
    const { container } = render(<AboutCreator open={false} onClose={vi.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });
});
