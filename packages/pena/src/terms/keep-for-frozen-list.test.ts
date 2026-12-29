import { describe, expect, it } from "vitest";
import { keepForFrozenList } from "./keep-for-frozen-list.js";

const count = keepForFrozenList((list: readonly string[]) => ({
  size: list.length,
}));

describe("keepForFrozenList", () => {
  it("gives a frozen list the same result again, and each list its own", () => {
    const frozen = Object.freeze(["a"]);
    const first = count(frozen);
    expect(count(frozen)).toBe(first);
    const other = count(Object.freeze(["a"]));
    expect(other).not.toBe(first);
    expect(count(Object.freeze(["a", "b"]))).toEqual({ size: 2 });
  });

  it("builds again for an unfrozen list, so a later change is seen", () => {
    const open = ["a"];
    expect(count(open)).toEqual({ size: 1 });
    open.push("b");
    expect(count(open)).toEqual({ size: 2 });
  });
});
