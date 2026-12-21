import {expect, it} from "vitest";
import {breadth, legendClass} from "../src/market";

it("counts unchanged observations separately", ()=>{
  expect(breadth([{change:0},{change:-4},{change:4}])).toEqual({up:1,down:1,unchanged:1});
});

it.each([
  [-4,0.5,"day0","vol0"],
  [0,4.8,"day2","vol1"],
  [4,8.5,"day4","vol4"],
] as const)("clamps %s percent and %s million shares", (change,volume,day,vol)=>{
  expect(legendClass({change,volume},false)).toBe(day);
  expect(legendClass({change,volume},true)).toBe(vol);
});
