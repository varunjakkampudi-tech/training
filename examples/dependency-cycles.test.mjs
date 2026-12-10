import assert from "node:assert/strict";
import test from "node:test";
import { analyzeDependencyCycles } from "./dependency-cycles.mjs";

test("separates cycle members, blocked dependents and independent work", () => {
  const vertices = ["build", "schema", "deploy", "smoke", "docs", "init", "lint"];
  const edges = [
    ["build", "schema"], ["schema", "build"], ["schema", "deploy"],
    ["deploy", "smoke"], ["init", "init"], ["lint", "build"], ["build", "schema"],
  ];
  const result = analyzeDependencyCycles(vertices, edges);
  assert.deepEqual(result.cyclicGroups.map((group) => [...group].sort()).sort(),
                   [["build", "schema"], ["init"]]);
  assert.deepEqual(result.blockedDependents, ["deploy", "smoke"]);
  const namedEdges = result.condensationEdges.map(([from, to]) =>
    [result.components[from].slice().sort().join(","), result.components[to].slice().sort().join(",")]);
  assert.deepEqual(namedEdges.sort(), [
    ["build,schema", "deploy"], ["deploy", "smoke"], ["lint", "build,schema"],
  ]);
});

test("agrees with matrix reachability on every loop-free four-vertex digraph", () => {
  const nodes = ["a", "b", "c", "d"];
  const candidates = nodes.flatMap((_, from) => nodes.flatMap((_, to) =>
    from === to ? [] : [[from, to]]));
  for (let mask = 0; mask < 4096; mask++) {
    const present = candidates.filter((_, bit) => mask & (1 << bit));
    // Independent transitive closure; no DFS, finish order, reversal or grouping logic.
    const reach = nodes.map(() => nodes.map(() => false));
    for (const [from, to] of present) reach[from][to] = true;
    for (let k = 0; k < nodes.length; k++)
      for (let i = 0; i < nodes.length; i++)
        for (let j = 0; j < nodes.length; j++)
          reach[i][j] ||= reach[i][k] && reach[k][j];

    const actual = analyzeDependencyCycles(
      nodes, present.map(([from, to]) => [nodes[from], nodes[to]]));
    const groupOf = new Map(actual.components.flatMap((group, index) =>
      group.map((id) => [id, index])));
    assert.equal(actual.components.flat().length, nodes.length, "exact partition size");
    assert.equal(groupOf.size, nodes.length, "all vertices assigned");
    const cyclic = new Set(actual.cyclicGroups.flat());
    const expectedEdges = new Set();
    for (let i = 0; i < nodes.length; i++) {
      assert.equal(cyclic.has(nodes[i]), reach[i][i], "nonempty cycle");
      for (let j = 0; j < nodes.length; j++) {
        assert.equal(groupOf.get(nodes[i]) === groupOf.get(nodes[j]),
                     i === j || (reach[i][j] && reach[j][i]), "mutual reachability");
      }
    }
    for (const [i, j] of present) {
      const from = groupOf.get(nodes[i]);
      const to = groupOf.get(nodes[j]);
      if (from !== to) expectedEdges.add(from + ":" + to);
    }
    assert.deepEqual(actual.condensationEdges.map(([from, to]) => from + ":" + to).sort(),
                     [...expectedEdges].sort(), "exact deduplicated component edges");
    assert.deepEqual(actual.blockedDependents, nodes.filter((_, to) =>
      !reach[to][to] && nodes.some((_, from) => reach[from][from] && reach[from][to])),
      "cycle descendants, not members");
  }
});

test("handles a deep acyclic graph without native recursion", () => {
  const vertices = Array.from({ length: 20_000 }, (_, index) => String(index));
  const edges = vertices.slice(1).map((id, index) => [vertices[index], id]);
  const result = analyzeDependencyCycles(vertices, edges);
  assert.equal(result.components.length, 20_000);
  assert.equal(result.condensationEdges.length, 19_999);
  assert.deepEqual(result.cyclicGroups, []);
  assert.deepEqual(result.blockedDependents, []);
});

test("accepts an empty graph and rejects malformed or undeclared edges", () => {
  assert.deepEqual(analyzeDependencyCycles([], []), {
    components: [], condensationEdges: [], cyclicGroups: [], blockedDependents: [],
  });
  assert.throws(() => analyzeDependencyCycles(["a", "a"], []), TypeError);
  assert.throws(() => analyzeDependencyCycles(["a"], [["a", "missing"]]), TypeError);
  assert.throws(() => analyzeDependencyCycles(["a"], [["a", "a", "a"]]), TypeError);
  assert.throws(() => analyzeDependencyCycles(null, []), TypeError);
});
