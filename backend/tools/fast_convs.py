"""Makes a dynamically quantised ONNX model faster by restoring its convolutions to float.

ONNX Runtime runs ConvInteger slowly on ordinary processors. Weights stay as they were
rounded, so results barely change; only the arithmetic does. Usage: fast_convs.py IN OUT
"""

import sys

import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper, numpy_helper


def inputs_of(graph) -> set[str]:
    """Every name the graph reads, including inside loops and branches."""
    names = {o.name for o in graph.output}
    for n in graph.node:
        names |= set(n.input)
        for a in n.attribute:
            for g in [a.g, *a.graphs] if a.type in (onnx.AttributeProto.GRAPH, onnx.AttributeProto.GRAPHS) else []:
                names |= inputs_of(g)
    return names


def convert(model: onnx.ModelProto) -> int:
    graph = model.graph
    weights = {i.name: i for i in graph.initializer}
    maker = {out: n for n in graph.node for out in n.output}
    users: dict[str, list] = {}
    for n in graph.node:
        for name in n.input:
            users.setdefault(name, []).append(n)

    def only_user(name, op):
        found = users.get(name, [])
        return found[0] if len(found) == 1 and found[0].op_type == op else None

    changed = 0
    for conv in [n for n in graph.node if n.op_type == "ConvInteger"]:
        source = maker.get(conv.input[0])
        cast = only_user(conv.output[0], "Cast")
        scale = cast and only_user(cast.output[0], "Mul")
        if not scale or not source or source.op_type != "DynamicQuantizeLinear" or conv.input[1] not in weights:
            continue
        factor = maker.get(next(i for i in scale.input if i != cast.output[0]))
        if not factor or factor.op_type != "Mul" or source.output[1] not in factor.input:
            continue
        weight_scale = weights.get(next(i for i in factor.input if i != source.output[1]))
        if weight_scale is None:
            continue
        w = numpy_helper.to_array(weights[conv.input[1]]).astype(np.float32)
        if len(conv.input) > 3 and conv.input[3] in weights:
            zero = numpy_helper.to_array(weights[conv.input[3]]).astype(np.float32)
            w -= zero.reshape(-1, *[1] * (w.ndim - 1)) if zero.size > 1 else zero.reshape(-1)[0]
        s = numpy_helper.to_array(weight_scale).astype(np.float32)
        w *= s.reshape(-1, *[1] * (w.ndim - 1)) if s.size > 1 else s.reshape(-1)[0]
        name = f"{conv.input[1]}_float"
        graph.initializer.append(numpy_helper.from_array(w, name))
        new = helper.make_node("Conv", [source.input[0], name], [scale.output[0]], name=f"{conv.name}_float")
        new.attribute.extend(conv.attribute)
        at = list(graph.node).index(scale)
        graph.node.remove(scale)
        graph.node.insert(at, new)
        graph.node.remove(conv)
        graph.node.remove(cast)
        changed += 1
    # Drop whatever nothing uses any more.
    while True:
        used = inputs_of(graph)
        dead = [n for n in graph.node if not any(o in used for o in n.output)]
        if not dead:
            break
        for n in dead:
            graph.node.remove(n)
    for i in [i for i in graph.initializer if i.name not in used]:
        graph.initializer.remove(i)
    return changed


if __name__ == "__main__":
    m = onnx.load(sys.argv[1])
    total = sum(n.op_type == "ConvInteger" for n in m.graph.node)
    print(f"{convert(m)} of {total} convolutions restored")
    onnx.save(m, sys.argv[2])
    # Not onnx.checker: it rejects the published Kokoro file as well.
    ort.InferenceSession(sys.argv[2], providers=["CPUExecutionProvider"])
    print("loads OK")
