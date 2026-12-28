// @vitest-environment jsdom
import React from "react";
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react";
import {PrivateWorkspace} from "../src/PrivateWorkspace";

afterEach(() => {cleanup(); localStorage.clear(); vi.unstubAllGlobals();});

it("queries only after token entry and keeps credentials ephemeral", async () => {
  const fetcher = vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.endsWith("private-search") ?
    {status: "informational", matches: [{symbol: "RELIANCE", name: "Reliance Industries Limited"}]} :
    url.endsWith("private-technicals") ? {status: "unavailable"} :
    {status: "informational", symbol: "RELIANCE",
    price: 100, asOf: "2026-12-28T09:57:00.000Z", cacheUpdatedAt: "2026-12-28T09:58:00.000Z",
    stale: false, unit: "INR_per_share", sourceUrl: "https://mcp.nseindia.in/cmmkt/mcp",
    open: 99, high: 101, low: 98, previousClose: 101, changePercent: -0.99,
    volume: 1000, fiftyTwoWeekHigh: 120, fiftyTwoWeekLow: 80})));
  vi.stubGlobal("fetch", fetcher);
  render(<PrivateWorkspace />);
  expect(screen.getByRole("button", {name: "Search company"}).hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getByLabelText("Private research key"), {target: {value: "private-test-token"}});
  fireEvent.change(screen.getByLabelText("NSE company or symbol"), {target: {value: "reliance"}});
  fireEvent.click(screen.getByRole("button", {name: "Search company"}));
  await waitFor(() => expect(screen.getByText("₹100")).toBeTruthy());
  expect(fetcher).toHaveBeenCalledWith("/api/private-quote", expect.objectContaining({method: "POST", cache: "no-store"}));
  expect(JSON.stringify(localStorage)).not.toContain("private-test-token");
  fireEvent.click(screen.getByRole("button", {name: "Save to watchlist"}));
  fireEvent.click(screen.getByRole("button", {name: /Watchlist/}));
  expect(screen.getByRole("button", {name: "RELIANCE"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name: "Lock"}));
  expect(screen.queryByText("₹100")).toBeNull();
});

it("uploads an existing browser list and enables cloud sync", async () => {
  localStorage.setItem("nse-private-symbols-v1", JSON.stringify(["RELIANCE"]));
  const fetcher = vi.fn().mockImplementation((_url: string, options: RequestInit) =>
    Promise.resolve(Response.json(options?.method === "PUT" ?
      {status: "ok", symbols: ["RELIANCE"], revision: "new-revision"} :
      {status: "ok", symbols: [], revision: null})));
  vi.stubGlobal("fetch", fetcher);
  render(<PrivateWorkspace />);
  fireEvent.change(screen.getByLabelText("Private research key"), {target: {value: "test-owner-token"}});
  fireEvent.click(screen.getByRole("button", {name: /Watchlist/}));
  fireEvent.click(screen.getByRole("button", {name: "Load cloud watchlist"}));
  await waitFor(() => expect(screen.getByRole("button", {name: "Upload browser copy"})).toBeTruthy());
  fireEvent.click(screen.getByRole("button", {name: "Upload browser copy"}));
  await waitFor(() => expect(screen.getByText("Cloud synced")).toBeTruthy());
  expect(fetcher).toHaveBeenCalledWith("/api/private-watchlist", expect.objectContaining({method: "PUT"}));
});

it("follows an unowned ticker without a portfolio", async () => {
  render(<PrivateWorkspace />);
  fireEvent.click(screen.getByRole("button", {name: /Watchlist/}));
  fireEvent.change(screen.getByLabelText("NSE symbol to follow"), {target: {value: "tcs"}});
  fireEvent.click(screen.getByRole("button", {name: "Add to watchlist"}));
  await waitFor(() => expect(screen.getByRole("button", {name: "TCS"})).toBeTruthy());
  expect(localStorage.getItem("nse-private-symbols-v1")).toBe('["TCS"]');
});
