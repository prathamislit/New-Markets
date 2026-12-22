// @vitest-environment jsdom
import React from "react";
import {afterEach, expect, it} from "vitest";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import App from "../src/App";

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

it("opens dated evidence and a routed dossier from keyboard search", () => {
  render(<App />);
  fireEvent.keyDown(window, {key: "/"});
  const input = screen.getByRole("combobox", {name: "Company search"});
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, {target: {value: "deltabank"}});
  fireEvent.keyDown(input, {key: "Enter"});
  expect(screen.getByRole("dialog").textContent).toContain("Stale");
  expect(screen.getByRole("dialog").textContent).toContain("Unavailable");
  const open = screen.getByText("Open full dossier");
  open.focus();
  fireEvent.keyDown(open, {key: "Enter"});
  // jsdom does not synthesize native button activation.
  fireEvent.click(open);
  expect(document.activeElement).toBe(screen.getByRole("heading", {level:1}));
  expect(location.pathname).toBe("/company/demo-deltabank");
  expect(screen.getAllByRole("heading", {level: 2}).map(h => h.textContent)).toEqual([
    "Revenue, profit, cash flow, and debt",
    "Price action and technical signals",
    "News, filings, and acquisitions",
    "Business model and competitive position",
    "Valuation and peer comparison",
    "Risks, scenarios, and thesis tests",
  ]);
});

it("filters industries, opens companies and restores focus", () => {
  render(<App />);
  fireEvent.change(screen.getByLabelText("Sector"), {target: {value: "Finance"}});
  expect(screen.queryByRole("button", {name: /^LUMEN/})).toBeNull();
  const cell = screen.getByRole("button", {name: /^DELTABANK/});
  cell.focus();
  fireEvent.click(cell);
  fireEvent.keyDown(window, {key: "Escape"});
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(cell);
});

it("keeps domestic coverage first and watchlist risks last", () => {
  render(<App />);
  fireEvent.click(screen.getByText("Daily Research Brief"));
  expect(screen.getAllByRole("heading", {level: 2}).map(h => h.textContent)).toEqual([
    "Indian moves and breadth", "RBI policy, rates, rupee",
    "Global transmission to India", "Company earnings, filings, deals",
    "Upcoming catalysts and watchlist risks",
  ]);
});

it("keeps portfolio access isolated from the web interface", () => {
  render(<App />);
  fireEvent.click(screen.getByText("Portfolio"));
  expect(screen.getByText("Mac only")).toBeTruthy();
  expect(document.querySelector("main input, main form")).toBeNull();
});

it("resolves company names and links to dated evidence", () => {
  render(<App />);
  const input = screen.getByRole("combobox", {name: "Company search"});
  fireEvent.change(input, {target: {value: "Lumen Logic"}});
  fireEvent.keyDown(input, {key: "Enter"});
  const panel = screen.getByRole("dialog");
  fireEvent.click(screen.getByText(/shares · Evidence/));
  expect(panel.textContent).toContain("demo-lumen");
  expect(panel.textContent).toContain("23 Nov 2026 · 15:30 IST");
});

it("handles deep links without silently substituting other issuers", () => {
  history.replaceState({}, "", "/company/demo-lumen");
  render(<App />);
  expect(screen.getByRole("heading", {level: 1}).textContent).toContain("Lumen Logic");
  history.replaceState({}, "", "/company/unknown");
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.getByText("Research unavailable")).toBeTruthy();
});

it("keeps each horizon separate and labels missing evidence", () => {
  history.replaceState({}, "", "/company/demo-lumen");
  render(<App />);
  const tabs = screen.getAllByRole("tab", {name: /weeks|year|multiyear/i});
  expect(tabs).toHaveLength(3);
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(tabs[0], {key: "ArrowRight"});
  expect(document.activeElement).toBe(tabs[1]);
  expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  const panel = screen.getByRole("tabpanel");
  expect(panel.getAttribute("aria-labelledby")).toBe(tabs[1].id);
  expect(panel.textContent).toContain("Months to one year · Unavailable");
  expect(panel.textContent).not.toContain("Multiyear · Unavailable");
  expect(panel.textContent).toContain("Verified source: Unavailable");
});

it("returns focus to the search trigger after cancelling a panel", () => {
  render(<App />);
  const input = screen.getByRole("combobox", {name: "Company search"});
  input.focus();
  fireEvent.change(input, {target: {value: "LUMEN"}});
  fireEvent.keyDown(input, {key: "Enter"});
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.keyDown(window, {key: "Escape"});
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(input);
});
