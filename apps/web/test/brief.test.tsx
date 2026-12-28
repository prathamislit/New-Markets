// @vitest-environment jsdom
import React from "react";
import {afterEach, expect, it} from "vitest";
import {cleanup, render, screen} from "@testing-library/react";
import {DailyBrief} from "../src/DailyBrief";

afterEach(cleanup);

it("separates fixed synthetic breadth from unavailable source groups", () => {
  render(<DailyBrief/>);
  expect(screen.getAllByRole("heading", {level:2})).toHaveLength(5);
  expect(screen.getByText(/Synthetic fixture · 23 Nov 2026/)).toBeTruthy();
  expect(screen.getAllByText("Verified coverage unavailable.")).toHaveLength(4);
  expect(screen.getAllByText("No dated source")).toHaveLength(4);
});
