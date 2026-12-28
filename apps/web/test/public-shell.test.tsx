// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PublicShell } from "../src/PublicShell";

afterEach(() => { cleanup(); history.replaceState({}, "", "/"); });

it("shows four modules without implying verified prices", () => {
  render(<PublicShell />);
  expect(screen.getByRole("searchbox", { name: "Company search" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getAllByRole("navigation")[0]?.querySelectorAll("button")).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: /Daily research brief/ }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Daily research brief");
  expect(screen.getByRole("status").textContent).toContain("Awaiting approved research");
  expect(document.body.textContent).not.toMatch(/DELTABANK|₹\d/);
});

it("fails closed on deep research routes and returns to workspace", () => {
  history.replaceState({}, "", "/company/unknown");
  render(<PublicShell />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Company research unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Return to workspace" }));
  expect(location.pathname).toBe("/");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Market map");
});
