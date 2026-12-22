// @vitest-environment jsdom
import React from "react";
import {afterEach, expect, it} from "vitest";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {Watchlist} from "../src/Watchlist";

afterEach(() => { cleanup(); localStorage.clear(); });

it("edits synthetic watchlist entries without sending alerts", () => {
  render(<Watchlist select={() => {}} />);
  expect(screen.getByText("SIMULATION ONLY")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name: "Remove DELTABANK"}));
  expect(screen.queryByRole("button", {name: "Remove DELTABANK"})).toBeNull();
  expect(localStorage.getItem("nse-synthetic-watchlist-v1")).not.toContain("demo-deltabank");
  fireEvent.change(screen.getByLabelText("Add company"), {target:{value:"demo-deltabank"}});
  fireEvent.click(screen.getByRole("button", {name:"Add to watchlist"}));
  expect(screen.getByRole("button", {name:"Remove DELTABANK"})).toBeTruthy();
  expect(screen.getByText(/No notifications or live prices/)).toBeTruthy();
});

it("validates sample thresholds and keeps delivery disabled", () => {
  render(<Watchlist select={() => {}} />);
  const input = screen.getByLabelText("Absolute move percent");
  const preview = screen.getByRole("button", {name:"Preview rule"});
  expect(preview.hasAttribute("disabled")).toBe(true);
  fireEvent.change(input, {target:{value:"2.5"}});
  fireEvent.click(preview);
  expect(screen.getByRole("status").textContent).toContain("move above 2.5% · delivery disabled");
  fireEvent.change(input, {target:{value:"101"}});
  expect(preview.hasAttribute("disabled")).toBe(true);
});
