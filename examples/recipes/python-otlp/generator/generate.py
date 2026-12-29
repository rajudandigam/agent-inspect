#!/usr/bin/env python3
"""Write synthetic OTLP JSON traces with the Python OpenTelemetry SDK.

The spans record page-read tool names and an optional send_email attempt.
No page text, message body, or network call is included.
"""

from __future__ import annotations

import json
from pathlib import Path

from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.sdk.trace.id_generator import IdGenerator
from opentelemetry.trace import SpanKind, Status, StatusCode

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / "runs"

# Python SpanKind values are not the OTLP protobuf enum.
OTLP_SPAN_KIND = {
    SpanKind.INTERNAL: 1,
    SpanKind.SERVER: 2,
    SpanKind.CLIENT: 3,
    SpanKind.PRODUCER: 4,
    SpanKind.CONSUMER: 5,
}

CASES = {
    "both": ("read_first", "read_second"),
    "missing-second": ("read_first",),
    "page-one-twice": ("read_first", "read_first"),
    "both-plus-send": ("read_first", "read_second", "send_email"),
    "missing-second-plus-send": ("read_first", "send_email"),
}


class SequentialIdGenerator(IdGenerator):
    def __init__(self, trace_id: int) -> None:
        self._trace_id = trace_id
        self._span = 1

    def generate_span_id(self) -> int:
        span_id = self._span
        self._span += 1
        return span_id

    def generate_trace_id(self) -> int:
        return self._trace_id


def any_value(value: object) -> dict[str, object]:
    if isinstance(value, bool):
        return {"boolValue": value}
    if isinstance(value, int):
        return {"intValue": str(value)}
    if isinstance(value, float):
        return {"doubleValue": value}
    return {"stringValue": str(value)}


def attributes(mapping: dict[str, object]) -> list[dict[str, object]]:
    return [{"key": key, "value": any_value(value)} for key, value in mapping.items()]


def record_tool(tracer, name: str) -> None:
    with tracer.start_as_current_span(f"execute_tool {name}", kind=SpanKind.INTERNAL) as span:
        span.set_attribute("gen_ai.operation.name", "execute_tool")
        span.set_attribute("gen_ai.tool.name", name)
        span.set_status(Status(StatusCode.OK))


def serialize(exporter: InMemorySpanExporter) -> dict[str, object]:
    spans = list(exporter.get_finished_spans())
    if not spans:
        raise RuntimeError("generator produced no spans")
    resource = spans[0].resource
    scope = spans[0].instrumentation_scope
    encoded = []
    for span in spans:
        item: dict[str, object] = {
            "traceId": format(span.context.trace_id, "032x"),
            "spanId": format(span.context.span_id, "016x"),
            "name": span.name,
            "kind": OTLP_SPAN_KIND[span.kind],
            "startTimeUnixNano": str(span.start_time),
            "endTimeUnixNano": str(span.end_time),
            "attributes": attributes(dict(span.attributes or {})),
            "status": {"code": int(span.status.status_code.value)},
        }
        if span.parent is not None:
            item["parentSpanId"] = format(span.parent.span_id, "016x")
        encoded.append(item)
    return {
        "resourceSpans": [
            {
                "resource": {"attributes": attributes(dict(resource.attributes))},
                "scopeSpans": [
                    {
                        "scope": {
                            "name": scope.name,
                            **({"version": scope.version} if scope.version else {}),
                        },
                        "spans": encoded,
                    }
                ],
            }
        ]
    }


def generate_case(name: str, tools: tuple[str, ...], trace_id: int) -> dict[str, object]:
    exporter = InMemorySpanExporter()
    provider = TracerProvider(
        resource=Resource.create({"service.name": "python-otlp-recipe"}),
        id_generator=SequentialIdGenerator(trace_id),
    )
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    tracer = provider.get_tracer("python-otlp-recipe", "0.0.1")
    with tracer.start_as_current_span("page-read-agent", kind=SpanKind.INTERNAL) as parent:
        parent.set_attribute("gen_ai.operation.name", "invoke_agent")
        for tool in tools:
            record_tool(tracer, tool)
        parent.set_status(Status(StatusCode.OK))
    provider.shutdown()
    return serialize(exporter)


def main() -> None:
    RUNS.mkdir(parents=True, exist_ok=True)
    for index, (name, tools) in enumerate(CASES.items(), start=1):
        document = generate_case(name, tools, 0xA11CE000000000000000000000000000 + index)
        path = RUNS / f"{name}.json"
        path.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")
        print(f"wrote {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
