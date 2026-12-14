import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { checkBeatShape } from "../src/beat-shape.ts";

const errors = (params: unknown): string[] => {
  const result = checkBeatShape({
    params,
    script: [{ say: "It keeps going." }],
  });
  return "errors" in result ? result.errors : [];
};

void suite("beat shape", () => {
  void test("a clock param is declared with clock: true and a number", () => {
    assert.deepEqual(errors({ t: { value: 0, clock: true } }), []);
    assert.deepEqual(errors({ t: { value: 0, clock: "yes" } }), [
      'params.t.clock: true makes the param a clock, counting playback seconds from its value; leave "clock" out for an ordinary param',
    ]);
    assert.equal(errors({ t: { value: 0, clock: false } }).length, 1);
    assert.deepEqual(errors({ t: { value: true, clock: true } }), [
      'params.t: a clock counts seconds, so its "value" is the number it starts from, such as {"value": 0, "clock": true}',
    ]);
  });

  void test("a line's rest is true or false, never a length, and only on a line (#219)", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(check([{ say: "Drag it.", rest: true }]), []);
    assert.deepEqual(check([{ say: "Drag it.", rest: false }]), []);
    const length =
      '"rest": true leaves a short quiet after the line, for the user to try the control it invites them to; the player sets how long, since beats have no seconds';
    assert.deepEqual(check([{ say: "Drag it.", rest: 4 }]), [
      `script[0].rest: true or false, not 4. ${length}`,
    ]);
    assert.deepEqual(check([{ say: "Drag it.", rest: "long" }]), [
      `script[0].rest: true or false, not "long". ${length}`,
    ]);
    assert.deepEqual(check([{ say: "Drag it.", rest: null }]), [
      `script[0].rest: true or false, not null. ${length}`,
    ]);
    const elsewhere =
      '(a short quiet after a line, for the user to try the control it invites them to, is "rest": true on that say step; the player sets how long, since beats have no seconds)';
    // The session that asked for it wrote {"hold": 4}.
    assert.deepEqual(check([{ say: "Drag it.", hold: 4 }]), [
      `script[0] (say): unknown key "hold" ${elsewhere}`,
    ]);
    assert.deepEqual(
      check([
        { say: "Drag it." },
        { add: { id: "a", use: "Dot" }, rest: true },
      ]),
      [`script[1] (add): unknown key "rest" ${elsewhere}`],
    );
  });

  void test("play is a step of its own, timed like the others, never in seconds", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { say: "Do, re." },
        { play: { notes: ["C4", "D4"] }, at: ["do", "re"], over: "line" },
      ]),
      [],
    );
    assert.deepEqual(check([{ play: ["C4"] }]), [
      'script[0].play: {"notes": ["C4", "G4"], "wave"?: "sine" | "harmonic" | "pluck" | "square", "pulse"?: id or ids}; a list inside "notes" is a chord (guide: sound)',
    ]);
    assert.deepEqual(check([{ play: { notes: ["C4"] }, duration: 1 }]), [
      'script[0] (play): unknown key "duration" (beats have no seconds; use "at" a word of the line and "over" a span)',
    ]);
  });

  void test("a derived param is its expression alone", () => {
    assert.deepEqual(
      errors({ day: { value: 1 }, g: { $: "max(0, day * 2)" } }),
      [],
    );
    assert.deepEqual(errors({ g: { $: "day * 2", min: 0, label: "g" } }), [
      'params.g: a derived param is only {"$": "expression"}, computed from other params; it takes no "min" or "label", since its value follows the params it reads',
    ]);
    assert.deepEqual(errors({ g: { $: 3 } }), [
      'params.g.$: the expression the param is derived by, as a string, such as {"$": "max(0, day * (temp - 50))"}',
    ]);
    assert.deepEqual(errors({ g: "day * 2" }), [
      'params.g: {"value": a number or a boolean, …}, or {"$": "expression"} for a param derived from others',
    ]);
  });

  void test("a node's opacity is a number or an expression; z and rotate are numbers", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", opacity: { $: "x > 1" } } },
        { set: "o", opacity: { $: "x > 2 ? 1 : 0.2" } },
      ]),
      [],
    );
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", opacity: "half" } },
        { add: { id: "p", use: "Dot", z: { $: "k" } } },
      ]),
      [
        'script[0].add.opacity: a number from 0 (hidden) to 1, or an expression such as {"$": "depth >= 3 ? 1 : 0.2"}',
        "script[1].add.z: a number",
      ],
    );
  });

  void test("a param that scrubs the story is a number with a range, moved only by the script", () => {
    assert.deepEqual(
      errors({ h: { value: 0, min: 0, max: 24, scrub: true } }),
      [],
    );
    assert.deepEqual(errors({ h: { value: 0, min: 0, max: 24, scrub: 1 } }), [
      `params.h.scrub: true makes the param the story's own measure, which its control moves the story by; leave "scrub" out for an ordinary param`,
    ]);
    assert.deepEqual(errors({ h: { value: true, scrub: true } }), [
      'params.h: only a number scrubs the story; "h" is true/false',
    ]);
    assert.deepEqual(errors({ h: { value: 0, max: 24, scrub: true } }), [
      'params.h: a param that scrubs the story needs "min" and "max", the range its control spans, such as {"value": 0, "min": 0, "max": 24, "scrub": true}',
    ]);
    assert.deepEqual(
      errors({ h: { value: 0, min: 0, max: 24, clock: true, scrub: true } }),
      [
        "params.h: a param that scrubs the story moves only as the script animates it, so it cannot be a clock as well; give that a param of its own",
      ],
    );
  });

  void test("a param relaxes toward a value at a rate, as a number param", () => {
    const relax = { to: 0, rate: 0.2 };
    assert.deepEqual(errors({ a: { value: 1, min: 0, max: 1, relax } }), []);
    const usage =
      'params.a.relax: {"to": <the value it drains toward>, "rate": <units a second, above 0>}, such as {"to": 0, "rate": 0.2}';
    for (const bad of [{ to: 0 }, { to: 0, rate: 0 }, { to: "0", rate: 1 }]) {
      assert.deepEqual(errors({ a: { value: 1, relax: bad } }), [usage]);
    }
    assert.deepEqual(errors({ a: { value: true, relax } }), [
      'params.a: only a number param relaxes; "a" is true/false',
    ]);
    assert.deepEqual(errors({ a: { value: 1, clock: true, relax } }), [
      "params.a: a clock counts time by itself, so it cannot relax as well; give the drain a param of its own",
    ]);
    assert.deepEqual(errors({ a: { value: 1, min: 0.5, max: 1, relax } }), [
      "params.a.relax.to: 0 is outside its range, 0.5 to 1",
    ]);
  });

  void test("a param integrates a rate written as an expression, from 0 or a number (#197)", () => {
    assert.deepEqual(errors({ pos: { integrate: "speed" } }), []);
    assert.deepEqual(
      errors({ pos: { value: 2, integrate: "2 * on", label: "position" } }),
      [],
    );
    assert.deepEqual(errors({ pos: { integrate: { $: "2 * on" } } }), [
      'params.pos.integrate: the rate is an expression already, so write it as a string: {"integrate": "2 * on"}',
    ]);
    assert.deepEqual(errors({ pos: { integrate: 3 } }), [
      'params.pos.integrate: the rate the param counts, in units a second, as an expression of params in a string, such as {"integrate": "speed"} or {"integrate": "2 * on"}',
    ]);
    assert.deepEqual(errors({ pos: { value: true, integrate: "speed" } }), [
      'params.pos.value: a param that integrates a rate counts from a number, 0 unless given, such as {"value": 0, "integrate": "speed"}',
    ]);
    assert.deepEqual(
      errors({ pos: { integrate: "speed", clock: "t", min: 0 } }),
      [
        'params.pos: a param that integrates a rate is {"integrate": "rate", "value"?: where it starts, "label"?}; it counts by itself, as a clock does, so it takes no "clock" or "min". Its speed is the rate: to change it, change what the rate reads',
      ],
    );
  });

  void test("click says what a click does: add, set or toggle, or the param alone", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "p", use: "Dot", click: { param: "a", add: 0.3 } } },
        { set: "p", click: { param: "on", toggle: true, label: "lamp" } },
        { set: "p", click: { param: "swing" } },
        { set: "p", click: null },
      ]),
      [],
    );
    const errs = check([
      { add: { id: "p", use: "Dot", click: { param: "a", add: "lots" } } },
      { set: "p", click: { param: "a", add: 1, set: 2 } },
      { set: "p", click: "a" },
    ]);
    assert.equal(errs.length, 3);
    assert.match(
      errs[0]!,
      /^script\[0\]\.add\.click: \{"param": "<param>", "add": <amount>\}/,
    );
    assert.equal(
      errs[1],
      'script[1].click: one of "add" and "set", as a click does one thing',
    );
    assert.match(errs[2]!, /^script\[2\]\.click: /);
  });

  void test("a click may play, alone or with a param, and a play step may stagger by names", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "kb", use: "Keyboard", click: { play: true } } },
        { set: "kb", click: { play: { wave: "pluck" } } },
        { set: "kb", click: { param: "k", set: 1, play: { notes: ["C4"] } } },
        { say: "C, then G." },
        { play: { notes: ["C4", "G4"] }, stagger: "names" },
      ]),
      [],
    );
    const errs = check([
      { add: { id: "kb", use: "Keyboard", click: { play: "yes" } } },
      { set: "kb", click: { add: 1, play: true } },
      { set: "kb", stagger: "names", props: {} },
    ]);
    assert.equal(errs.length, 3);
    assert.match(
      errs[0]!,
      /^script\[0\]\.add\.click: .*"play": true to sound the key or note pressed/,
    );
    assert.equal(
      errs[1],
      'script[1].click: "add" changes a param, so name it: {"param": "<param>", "add": …}',
    );
    assert.equal(
      errs[2],
      "script[2].stagger: true, to bring a list of nodes in one after another",
    );
  });

  void test("within names a node: a string on add, a string or null on set", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", within: "cell" } },
        { set: "o", within: null },
        { set: "o", within: "cell" },
      ]),
      [],
    );
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", within: 3 } },
        { set: "o", within: ["cell"] },
      ]),
      [
        "script[0].add.within: the id of the node whose shape this one sits inside",
        "script[1].within: the id of the node whose shape it sits inside, or null for none",
      ],
    );
  });

  void test("backdrop is true or false, on add and on set", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", backdrop: true } },
        { set: "o", backdrop: false },
      ]),
      [],
    );
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot", backdrop: "yes" } },
        { set: "o", backdrop: null },
      ]),
      [
        "script[0].add.backdrop: true marks the node as background texture, false as content",
        "script[1].backdrop: true marks the node as background texture, false as content",
      ],
    );
  });

  void test("space names a 3D world on add, and on set, or null for none", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Mesh", space: "world" } },
        { set: "o", space: null },
      ]),
      [],
    );
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Mesh", space: null } },
        { set: "o", space: 3 },
      ]),
      [
        'script[0].add.space: the name of a 3D world the node shares with others, such as "world", so their drawings sort by depth together',
        'script[1].space: the name of a 3D world the node shares with others, such as "world", so their drawings sort by depth together, or null for none',
      ],
    );
  });

  void test("placement keys beside a node's own say they go under place", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([{ add: { id: "o", use: "Organ", origin: [1, -0.5] } }]),
      [
        'script[0].add: "origin" is a placement and belongs under "place": write "place": {"origin":[1,-0.5]}',
      ],
    );
    // Joined with the place there is, and on a set too, where "at"
    // stays the step's own timing word.
    assert.deepEqual(
      check([
        { say: "Then it moves." },
        {
          set: "o",
          place: { beside: "a" },
          gap: 0.3,
          side: "left",
          at: "moves",
        },
      ]),
      [
        'script[1] (set): "gap", "side" are placements and belong under "place": write "place": {"beside":"a","gap":0.3,"side":"left"}',
      ],
    );
    // A size beside a node's own keys is a relation of its own, beside
    // the place there is (notebooks/authoring.md, 2026-12-12).
    assert.deepEqual(
      check([
        { add: { id: "a", use: "Dot", scale: 0.8 } },
        { add: { id: "b", use: "Dot", place: { at: "left" }, width: 3 } },
        {
          add: {
            id: "c",
            use: "Dot",
            place: [{ at: "top" }, { height: 2 }],
            fit: true,
            offset: [0, -1],
          },
        },
      ]),
      [
        'script[0].add: "scale" is a placement and belongs under "place": write "place": {"scale":0.8}',
        'script[1].add: "width" is a placement and belongs under "place": write "place": [{"at":"left"},{"width":3}]',
        'script[2].add: "fit", "offset" are placements and belong under "place": write "place": [{"at":"top","offset":[0,-1]},{"height":2},{"fit":true}]',
      ],
    );
  });

  void test("node keys on an add step say where they go, opacity what to use", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { add: { id: "o", use: "Dot" }, opacity: 0.4 },
        { add: { id: "p", use: "Dot" }, z: 2 },
      ]),
      [
        'script[0] (add): unknown key "opacity" (a node\'s lasting opacity belongs inside it: {"add": {"id": …, "use": …, "opacity": 0.5}}; to fade it in as it arrives, give the step "style": "fade"; to bring a list in one after another, "stagger": true)',
        'script[1] (add): unknown key "z" (it belongs inside the node: {"add": {"id": …, "use": …, "z": …}})',
      ],
    );
  });

  void test("at is a word, or one word per node of a list", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { say: "Dread, then the body." },
        {
          add: [
            { id: "a", use: "Dot" },
            { id: "b", use: "Dot" },
          ],
          at: ["dread", "body"],
        },
        { pulse: ["a", "b"], at: "dread", stagger: true },
      ]),
      [],
    );
    const list =
      'a word of the line, as a string, or for a list of nodes one word per node, such as ["dread", "body"]';
    assert.deepEqual(
      check([
        { add: { id: "a", use: "Dot" }, at: [] },
        { add: { id: "b", use: "Dot" }, at: ["dread", 2] },
        { add: { id: "c", use: "Dot" }, at: 3, over: ["x"] },
        { pulse: "a", stagger: "yes" },
      ]),
      [
        `script[0].at: ${list}`,
        `script[1].at: ${list}`,
        `script[2].at: ${list}`,
        "script[2].over: a word of the line, as a string",
        "script[3].stagger: true, to bring a list of nodes in one after another",
      ],
    );
  });

  void test("via on set is arc or a list of names; shape on flow is a node id", () => {
    const check = (script: unknown[]): string[] => {
      const result = checkBeatShape({ script });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(
      check([
        { set: "her", place: { beside: "s2" }, via: "arc" },
        { set: "her", place: { beside: "s3" }, via: ["c1", "golgi.trans"] },
        { flow: ["golgi.trans", "membrane"], shape: "vesicle" },
      ]),
      [],
    );
    assert.deepEqual(
      check([
        { set: "her", place: { beside: "s2" }, via: "hop" },
        { flow: ["a", "b"], shape: ["vesicle"] },
      ]),
      [
        'script[0].via: how the node travels to its new place: "arc" to hop over, or a list of connectors, arrows, nodes or parts ("golgi.trans") to travel along, in order',
        "script[1].shape: the id of a node whose drawing travels in place of the packet",
      ],
    );
  });
});

void suite("beat shape of motion", () => {
  const shape = (script: unknown[]): string[] => {
    const result = checkBeatShape({ script });
    return "errors" in result ? result.errors : [];
  };

  void test("an animate goes to a value, through several, or there and back", () => {
    assert.deepEqual(
      shape([
        { say: "Go." },
        { animate: "k", to: [3, 4, 5], at: ["go", "go", "go"] },
        { animate: "lick", to: 1, times: 3 },
        { animate: "lick", to: 1, back: true },
        { animate: "t.rate", to: 0.1 },
        { animate: "s", to: "@owl.prov" },
      ]),
      [],
    );
    const wrong = `script[0].to: the param's new value, a number or a boolean, a list of numbers to go through in turn, such as [3, 4, 5], or "@owl.prov", a point for a node riding a path by the param to stop nearest`;
    assert.deepEqual(shape([{ animate: "k", to: ["a"] }]), [wrong]);
    assert.deepEqual(shape([{ animate: "k", to: "owl.prov" }]), [wrong]);
    assert.deepEqual(shape([{ animate: "k", to: 1, times: 1.5 }]), [
      "script[0].times: how many times it goes there and back, a whole number from 1",
    ]);
    assert.deepEqual(shape([{ animate: "k", to: 1, times: 2, back: false }]), [
      'script[0]: "times" counts trips there and back, so it cannot have "back": false; leave "back" out',
    ]);
  });

  void test("an animate names several params with their values, and a set given params shows that form (#178)", () => {
    assert.deepEqual(
      shape([
        { say: "Reset." },
        { animate: { a: 1, b: 0.5, on: true }, at: "Reset", ease: "snap" },
      ]),
      [],
    );
    assert.deepEqual(shape([{ animate: { a: 1 }, to: 1 }]), [
      'script[0]: "animate" names its params with their values, {"animate": {"a": 1, "b": 0.5}}, so it takes no "to"',
    ]);
    assert.deepEqual(shape([{ set: { params: { a: 1 } } }]), [
      'script[0].set: a node id, or a list of them; a param is set by an animate, several at once by name, {"animate": {"a": 1, "b": 0.5}, "at": "word", "ease": "snap"}',
    ]);
  });

  void test("a clock's rate is a number, and only a clock has one", () => {
    assert.deepEqual(errors({ t: { value: 0, clock: true, rate: 0.5 } }), []);
    assert.deepEqual(errors({ t: { value: 0, rate: 0.5 } }), [
      'params.t.rate: only a clock has a rate; add "clock": true, or leave "rate" out',
    ]);
    assert.deepEqual(errors({ t: { value: 0, clock: true, rate: "slow" } }), [
      "params.t.rate: how fast the clock counts, as a number: 1 is real time, 0.1 slow motion, 0 a freeze",
    ]);
  });

  void test("shake and flash name nodes or take true; shake's amount is bounded", () => {
    assert.deepEqual(
      shape([
        { shake: true, amount: 0.2 },
        { shake: ["lid", "pot.handle"] },
        { flash: true, color: "white" },
        { flash: "reg" },
      ]),
      [],
    );
    assert.deepEqual(shape([{ shake: 0.2 }]), [
      'script[0].shake: names what shakes, so true shakes the whole picture and "amount" says how far: {"shake": true, "amount": 0.2}',
    ]);
    assert.deepEqual(shape([{ shake: "lid", amount: 3 }]), [
      "script[0].amount: how far it shakes, in scene units, above 0 and at most 1; a node shakes 0.08 and the whole picture 0.15 unless told otherwise",
    ]);
    assert.deepEqual(shape([{ flash: false }]), [
      'script[0].flash: a node id or a part of one ("reg.value"), a list of them, or true to flash the whole picture',
    ]);
  });

  void test("a part comes back with an add of its name; a flow carries a label", () => {
    assert.deepEqual(
      shape([
        { remove: "toilet.brush" },
        { add: "toilet.brush" },
        { flow: ["m0", "bus", "reg"], label: "A9" },
      ]),
      [],
    );
    assert.deepEqual(shape([{ flow: ["bus"], label: "" }]), [
      'script[0].label: the value that travels, as text on a tag, such as "A9"',
    ]);
    assert.deepEqual(shape([{ flow: ["bus"], label: "A9", shape: "chip" }]), [
      'script[0]: a flow carries a "label" or a "shape", not both; give one',
    ]);
  });

  void test("a path to ride written beside a node's keys goes under place", () => {
    assert.deepEqual(
      shape([
        {
          add: { id: "brush", use: "Brush", along: "toilet.path", param: "s" },
        },
      ]),
      [
        'script[0].add: "along", "param" are placements and belong under "place": write "place": {"along":"toilet.path","param":"s"}',
      ],
    );
    // A drag's param stays inside the drag, and is not taken for one.
    assert.deepEqual(
      shape([{ add: { id: "k", use: "Dot", drag: { param: "x" } } }]),
      [],
    );
  });

  void test("roll is a style", () => {
    assert.deepEqual(
      shape([{ set: "reg", props: { label: "$08" }, style: "roll" }]),
      [],
    );
  });

  void test("a transition through a node is {zoom, out?}", () => {
    const check = (transition: unknown): string[] => {
      const result = checkBeatShape({
        scene: { name: "inside", transition },
        script: [{ say: "Inside." }],
      });
      return "errors" in result ? result.errors : [];
    };
    assert.deepEqual(check({ zoom: "alu" }), []);
    assert.deepEqual(check({ zoom: "alu", out: true }), []);
    assert.deepEqual(check("zoom"), []);
    assert.match(
      check({ into: "alu" })[0]!,
      /^scene\.transition: \{"zoom": "alu"\} dives into/,
    );
    assert.match(
      check({ zoom: "alu", out: "yes" })[0]!,
      /^scene\.transition\.out: true to pull back out/,
    );
    assert.match(
      check({ zoom: "alu", ease: "in" })[0]!,
      /"ease" is not part of a zoom/,
    );
    assert.match(
      check("dive")[0]!,
      /one of fade, slide, zoom, cut, or \{"zoom": "node"\}/,
    );
  });

  void test("versions are a list of {name, label?, params?}, on an add or a set", () => {
    const check = (
      versions: unknown,
      verb: "add" | "set" = "add",
    ): string[] => {
      const step =
        verb === "add"
          ? { add: { id: "pan", use: "Dot", versions } }
          : { set: "pan", versions };
      const result = checkBeatShape({ script: [{ say: "Two pans." }, step] });
      return "errors" in result ? result.errors : [];
    };
    const ok = [
      { name: "low", label: "low heat", params: { heat: 0.2 } },
      { name: "high", params: { heat: { $: "heat * 2" } } },
    ];
    assert.deepEqual(check(ok), []);
    assert.deepEqual(check(ok, "set"), []);
    assert.deepEqual(check(null, "set"), []);
    assert.match(
      check({ low: 0.2 })[0]!,
      /^script\[1\]\.add\.versions: a list of versions/,
    );
    assert.match(
      check([{ label: "low" }])[0]!,
      /versions\[0\]: \{"name": "low"/,
    );
    assert.match(
      check([{ name: "low heat" }])[0]!,
      /versions\[0\]\.name: "low heat" names the version as a part, "node\.low heat"; use letters, digits and _/,
    );
    assert.match(
      check([{ name: "low", heat: 0.2 }])[0]!,
      /unknown key "heat"; a version has name, label and params/,
    );
    assert.match(
      check([{ name: "low", params: 0.2 }])[0]!,
      /versions\[0\]\.params: the params as this version reads them/,
    );
  });
});
