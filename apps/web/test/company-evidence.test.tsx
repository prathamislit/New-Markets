// @vitest-environment jsdom
import React from "react";
import {afterEach, expect, it} from "vitest";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {CompanyEvidence} from "../src/CompanyEvidence";

afterEach(() => {cleanup(); localStorage.clear();});

it("requires dated linked evidence before calculating market and sector shares", () => {
  render(<CompanyEvidence symbol="RELIANCE" price={100} priceAsOf="2026-12-28T09:00:00Z" />);
  expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(2);
  fireEvent.click(screen.getByRole("button", {name: "Optional: add your own sources"}));
  fireEvent.change(screen.getByLabelText("Reporting period (e.g. FY2026)"), {target: {value: "FY2026"}});
  fireEvent.change(screen.getByLabelText("Issuer filing URL"), {target: {value: "https://example.com/issuer.pdf"}});
  fireEvent.change(screen.getByLabelText("Same-industry NSE peer calculation URL"), {target: {value: "https://example.com/peers.pdf"}});
  fireEvent.change(screen.getByLabelText("Revenue ₹ crore"), {target: {value: "20"}});
  fireEvent.change(screen.getByLabelText("NSE industry revenue ₹ crore"), {target: {value: "100"}});
  fireEvent.change(screen.getByLabelText("Outstanding shares (actual count)"), {target: {value: "10000000"}});
  fireEvent.click(screen.getByRole("button", {name: "Save evidence"}));
  expect(screen.getByText("20.00%")).toBeTruthy();
  expect(screen.getByText("100.00")).toBeTruthy();
  expect(localStorage.getItem("nse-owner-evidence-v1-RELIANCE")).toContain("FY2026");
});
