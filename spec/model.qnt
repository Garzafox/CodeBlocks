// CodeBlocks domain model: the Project aggregate and the GraphDefinition aggregate.
//
// This file describes the design. It does not describe the TypeScript code.
// A model-based test in TypeScript must mirror the commands and invariants below.
//
// Abstractions:
//   - A node has a kind and no other data. Position, literal values and types are out.
//   - A node of kind "call" has two input ports: "a" and "b".
//   - A node of kind "output" has one input port: "in".
//   - Other nodes have no input port. Every node except "output" has one output port.
//   - An edge is identified by its target (node, port). One input port holds at most one edge.
//   - Definition 0 is the entry. Its name is "main".

module model {
  type NodeKind = str  // "call" | "literal" | "input" | "output" | "fnref"

  type Edge = { src: int, dst: int, port: str }

  type Body = { nodes: int -> NodeKind, edges: Set[Edge] }

  type Definition = { name: str, isGraph: bool, body: Body }

  // Small limits keep the state space small.
  pure val DEF_IDS: Set[int] = Set(0, 1, 2)
  pure val NODE_IDS: Set[int] = Set(0, 1, 2, 3)
  pure val NAMES: Set[str] = Set("main", "f", "g")
  pure val KINDS: Set[str] = Set("call", "literal", "input", "output", "fnref")
  pure val ENTRY: int = 0

  var defs: int -> Definition

  // ---------------------------------------------------------------------------
  // Ports
  // ---------------------------------------------------------------------------

  pure def inputPorts(kind: NodeKind): Set[str] = {
    if (kind == "call") Set("a", "b")
    else if (kind == "output") Set("in")
    else Set()
  }

  pure def hasOutputPort(kind: NodeKind): bool = kind != "output"

  // ---------------------------------------------------------------------------
  // Graph queries
  // ---------------------------------------------------------------------------

  // The nodes reachable from `src` by one or more edges.
  pure def reachable(edges: Set[Edge], src: int): Set[int] = {
    val first = edges.filter(e => e.src == src).map(e => e.dst)
    NODE_IDS.fold(first, (acc, _) =>
      acc.union(edges.filter(e => acc.contains(e.src)).map(e => e.dst)))
  }

  pure def nodesOfKind(body: Body, kind: NodeKind): Set[int] =
    body.nodes.keys().filter(n => body.nodes.get(n) == kind)

  // Connect adds the edge `src -> dst` on `port`. It is legal only if no node cycle appears.
  // The edge that already uses the same target port is replaced, so it does not count.
  pure def connectOk(body: Body, src: int, dst: int, port: str): bool = and {
    body.nodes.keys().contains(src),
    body.nodes.keys().contains(dst),
    src != dst,
    hasOutputPort(body.nodes.get(src)),
    inputPorts(body.nodes.get(dst)).contains(port),
    not(reachable(body.edges, dst).contains(src)),
  }

  pure def withoutEdge(body: Body, dst: int, port: str): Set[Edge] =
    body.edges.filter(e => not(e.dst == dst and e.port == port))

  // ---------------------------------------------------------------------------
  // Commands on a graph definition
  // ---------------------------------------------------------------------------

  // A command is enabled only when all its preconditions hold.
  // A rejected command leaves the state unchanged.

  // Add a node. The node id is fresh. A body has at most one output node.
  // The entry has no input node.
  action addNode(d: int, n: int, kind: NodeKind): bool = {
    val df = defs.get(d)
    all {
      defs.keys().contains(d),
      df.isGraph,
      not(df.body.nodes.keys().contains(n)),
      kind == "output" implies nodesOfKind(df.body, "output").size() == 0,
      kind == "input" implies d != ENTRY,
      defs' = defs.set(d, { ...df, body: { ...df.body, nodes: df.body.nodes.put(n, kind) } }),
    }
  }

  // Connect two nodes. The new edge replaces any edge on the same target port.
  action connect(d: int, src: int, dst: int, port: str): bool = {
    val df = defs.get(d)
    all {
      defs.keys().contains(d),
      df.isGraph,
      connectOk(df.body, src, dst, port),
      defs' = defs.set(d, { ...df, body: { ...df.body,
        edges: withoutEdge(df.body, dst, port).union(Set({ src: src, dst: dst, port: port })) } }),
    }
  }

  // Remove a node and all edges that touch it.
  action removeNode(d: int, n: int): bool = {
    val df = defs.get(d)
    all {
      defs.keys().contains(d),
      df.isGraph,
      df.body.nodes.keys().contains(n),
      defs' = defs.set(d, { ...df, body: {
        nodes: df.body.nodes.keys().exclude(Set(n)).mapBy(k => df.body.nodes.get(k)),
        edges: df.body.edges.filter(e => e.src != n and e.dst != n) } }),
    }
  }

  // Remove the edge that ends on the given target port.
  action removeEdge(d: int, dst: int, port: str): bool = {
    val df = defs.get(d)
    all {
      defs.keys().contains(d),
      df.isGraph,
      df.body.edges.exists(e => e.dst == dst and e.port == port),
      defs' = defs.set(d, { ...df, body: { ...df.body, edges: withoutEdge(df.body, dst, port) } }),
    }
  }

  // ---------------------------------------------------------------------------
  // Command on the project
  // ---------------------------------------------------------------------------

  // Add a definition. The id is fresh. The name is unique in the project.
  // A new graph definition has one input node (id 0) and one output node (id 1), and no edge.
  // This is what the editor does. A new code definition has an empty body.
  action addDefinition(d: int, name: str, isGraph: bool): bool = all {
    not(defs.keys().contains(d)),
    defs.keys().forall(k => defs.get(k).name != name),
    defs' = defs.put(d, { name: name, isGraph: isGraph, body: {
      nodes: if (isGraph) Map(0 -> "input", 1 -> "output") else Map(),
      edges: Set() } }),
  }

  // ---------------------------------------------------------------------------
  // Invariants
  // ---------------------------------------------------------------------------

  // Project: definition names are unique.
  val uniqueNames: bool =
    defs.keys().forall(a => defs.keys().forall(b =>
      a != b implies defs.get(a).name != defs.get(b).name))

  // Project: the entry is a graph definition named "main" with no input node.
  val entryIsMain: bool = and {
    defs.keys().contains(ENTRY),
    defs.get(ENTRY).name == "main",
    defs.get(ENTRY).isGraph,
    nodesOfKind(defs.get(ENTRY).body, "input").size() == 0,
  }

  // Graph: a body has no node cycle.
  val acyclic: bool =
    defs.keys().forall(d =>
      defs.get(d).body.nodes.keys().forall(n =>
        not(reachable(defs.get(d).body.edges, n).contains(n))))

  // Graph: each input port has at most one edge.
  val oneEdgePerInputPort: bool =
    defs.keys().forall(d =>
      defs.get(d).body.edges.forall(e1 =>
        defs.get(d).body.edges.forall(e2 =>
          (e1.dst == e2.dst and e1.port == e2.port) implies e1 == e2)))

  // Graph: a body has at most one output node.
  val atMostOneOutput: bool =
    defs.keys().forall(d => nodesOfKind(defs.get(d).body, "output").size() <= 1)

  // Graph: each edge joins two existing nodes, from an output port to an input port.
  val edgesWellFormed: bool =
    defs.keys().forall(d =>
      defs.get(d).body.edges.forall(e => and {
        defs.get(d).body.nodes.keys().contains(e.src),
        defs.get(d).body.nodes.keys().contains(e.dst),
        hasOutputPort(defs.get(d).body.nodes.get(e.src)),
        inputPorts(defs.get(d).body.nodes.get(e.dst)).contains(e.port),
      }))

  // Project: only a graph definition has a body.
  val codeHasNoBody: bool =
    defs.keys().forall(d =>
      defs.get(d).isGraph or
        (defs.get(d).body.nodes.keys().size() == 0 and defs.get(d).body.edges.size() == 0))

  val allInvariants: bool = and {
    uniqueNames,
    entryIsMain,
    acyclic,
    oneEdgePerInputPort,
    atMostOneOutput,
    edgesWellFormed,
    codeHasNoBody,
  }

  // ---------------------------------------------------------------------------
  // Coverage checks
  // ---------------------------------------------------------------------------

  // Use these as "invariants" to see that the search reaches rich states.
  // A violation here is the expected result: it shows a reachable state.
  val noBodyWithThreeEdges: bool =
    not(defs.keys().exists(d => defs.get(d).body.edges.size() >= 3))
  val noThreeDefinitions: bool = defs.keys().size() < 3

  // ---------------------------------------------------------------------------
  // State machine
  // ---------------------------------------------------------------------------

  action init = defs' = Map(ENTRY -> { name: "main", isGraph: true, body: { nodes: Map(), edges: Set() } })

  action step = {
    nondet d = DEF_IDS.oneOf()
    nondet n = NODE_IDS.oneOf()
    nondet m = NODE_IDS.oneOf()
    nondet kind = KINDS.oneOf()
    nondet port = Set("a", "b", "in").oneOf()
    nondet name = NAMES.oneOf()
    nondet isGraph = Set(true, false).oneOf()
    any {
      addNode(d, n, kind),
      connect(d, n, m, port),
      removeNode(d, n),
      removeEdge(d, n, port),
      addDefinition(d, name, isGraph),
    }
  }
}
