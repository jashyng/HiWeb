import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Callout, type CalloutTone, calloutVariants } from "./callout.js";

describe("hiweb-suite callout", () => {
  it.each<{
    readonly tone: CalloutTone;
    readonly expectedRole: "note" | "alert";
    readonly expectedBgClass: string;
    readonly expectedBorderClass: string;
    readonly expectedAccentClass: string;
  }>([
    {
      tone: "info",
      expectedRole: "note",
      expectedBgClass: "bg-status-info-bg",
      expectedBorderClass: "border-l-status-info-fg",
      expectedAccentClass: "text-status-info-fg",
    },
    {
      tone: "tip",
      expectedRole: "note",
      expectedBgClass: "bg-status-success-bg",
      expectedBorderClass: "border-l-status-success-fg",
      expectedAccentClass: "text-status-success-fg",
    },
    {
      tone: "warning",
      expectedRole: "note",
      expectedBgClass: "bg-status-warning-bg",
      expectedBorderClass: "border-l-status-warning-fg",
      expectedAccentClass: "text-status-warning-fg",
    },
    {
      tone: "danger",
      expectedRole: "alert",
      expectedBgClass: "bg-status-danger-bg",
      expectedBorderClass: "border-l-status-danger-fg",
      expectedAccentClass: "text-status-danger-fg",
    },
  ])(
    "渲染 $tone 语义基调，使用语义令牌类与对应无障碍角色",
    ({ tone, expectedRole, expectedBgClass, expectedBorderClass, expectedAccentClass }) => {
      const { container } = render(
        <Callout tone={tone} title={`Heading for ${tone}`}>
          Body copy for {tone}.
        </Callout>,
      );

      const root = screen.getByRole(expectedRole);
      expect(root).toHaveAttribute("data-slot", "callout");
      expect(root).toHaveAttribute("data-tone", tone);
      expect(root).toHaveClass(expectedBgClass, expectedBorderClass, "print:break-inside-avoid");

      const title = container.querySelector('[data-slot="callout-title"]');
      expect(title).toHaveTextContent(`Heading for ${tone}`);
      expect(title).toHaveClass(expectedAccentClass);

      const content = container.querySelector('[data-slot="callout-content"]');
      expect(content).toHaveTextContent(`Body copy for ${tone}.`);

      const iconSlot = container.querySelector('[data-slot="callout-icon"]');
      expect(iconSlot).toHaveAttribute("aria-hidden", "true");
      expect(iconSlot).toHaveClass(expectedAccentClass);
      expect(iconSlot?.querySelector("svg")).toBeInTheDocument();
    },
  );

  it("默认基调为 info，支持省略标题、自定义图标槽位、隐藏图标及覆盖 ARIA role", () => {
    const { container, rerender } = render(<Callout>Plain informational body without title.</Callout>);

    const root = screen.getByRole("note");
    expect(root).toHaveAttribute("data-tone", "info");
    expect(container.querySelector('[data-slot="callout-title"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-slot="callout-content"]')).toHaveTextContent(
      "Plain informational body without title.",
    );

    rerender(
      <Callout
        tone="tip"
        title="Custom icon"
        icon={<span data-testid="custom-icon">★</span>}
        role="status"
        aria-label="Helpful status"
      >
        Content with custom icon.
      </Callout>,
    );

    const status = screen.getByRole("status", { name: "Helpful status" });
    expect(status).toHaveAttribute("data-tone", "tip");
    expect(screen.getByTestId("custom-icon")).toBeInTheDocument();
    expect(container.querySelector('[data-slot="callout-icon"]')).not.toHaveAttribute("aria-hidden");

    rerender(
      <Callout tone="warning" title="No icon" icon={null}>
        Icon slot suppressed.
      </Callout>,
    );
    expect(container.querySelector('[data-slot="callout-icon"]')).not.toBeInTheDocument();

    rerender(
      <Callout tone="danger" role="note" icon={false}>
        Danger callout with overridden role and false icon.
      </Callout>,
    );
    expect(screen.getByRole("note")).toHaveAttribute("data-tone", "danger");
    expect(container.querySelector('[data-slot="callout-icon"]')).not.toBeInTheDocument();
    expect(calloutVariants({ tone: "warning" })).toContain("bg-status-warning-bg");
  });

  it("保持服务端组件兼容、无硬编码色号与固定色板类名", () => {
    const ssrHtml = renderToString(
      <Callout tone="info" title="SSR check">
        Server rendered callout.
      </Callout>,
    );
    expect(ssrHtml).toContain('data-slot="callout"');
    expect(ssrHtml).toContain("SSR check");
    expect(ssrHtml).toContain("Server rendered callout.");

    const srcPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "callout.tsx");
    const src = readFileSync(srcPath, "utf8");
    expect(src.startsWith('"use client"')).toBe(false);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src).not.toMatch(
      /\b(?:bg|text|border)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/,
    );
  });
});
