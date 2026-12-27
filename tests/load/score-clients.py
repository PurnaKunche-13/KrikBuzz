#!/usr/bin/env python3
"""Real independent TCP/WebSocket clients speaking Engine.IO 4 / Socket.IO 5.

Standard library only. Connect exclusively to a local isolated benchmark gateway.
The clients acknowledge both public subscription routes and verify every score
frame, exact payload consistency, ordered revisions and latency. No browser DOM.
"""
import argparse
import asyncio
import base64
import collections
import hashlib
import json
import os
import secrets
import struct
import time

GUID = b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MATCH = "sm-100000"


def emit(**data):
    print(json.dumps(data, separators=(",", ":")), flush=True)


def masked_frame(payload, opcode=1):
    length = len(payload)
    if length >= 126:
        raise ValueError("Unexpected long client control packet")
    mask = os.urandom(4)
    return (
        bytes([0x80 | opcode, 0x80 | length])
        + mask
        + bytes(value ^ mask[i % 4] for i, value in enumerate(payload))
    )


class State:
    def __init__(self, args):
        self.args = args
        self.peers = set()
        self.ready = 0
        self.connected = 0
        self.errors = 0
        self.examples = []
        self.stopping = False
        self.received = [0] * args.updates
        self.hist = [collections.Counter() for _ in range(args.updates)]
        self.payloads = {}
        self.acknowledged = asyncio.Event()
        self.completed = asyncio.Event()

    def error(self, message):
        self.errors += 1
        if len(self.examples) < 12:
            self.examples.append(str(message))

    def mark_ready(self):
        self.ready += 1
        if self.ready == self.args.clients:
            self.acknowledged.set()

    def score(self, peer, payload, now_ns):
        expected = peer.sequence + 1
        if expected > self.args.updates:
            self.error("Unexpected additional score update")
            return
        previous = self.payloads.get(expected)
        if previous is None:
            # Decode a full representative payload once per revision; all
            # other clients must receive exactly those same complete bytes.
            event, packet = json.loads(payload[2:])
            score = packet["match"]["score"]
            if (
                event != "score-update"
                or packet["matchId"] != MATCH
                or packet["match"]["id"] != MATCH
                or score["feedRevision"] != expected
                or score["runs"] != 80 + expected
                or score["sequence"] != expected
                or not isinstance(packet["receivedAt"], int)
            ):
                raise ValueError("Score content or revision mismatch")
            previous = (payload, packet["receivedAt"])
            self.payloads[expected] = previous
        if payload != previous[0]:
            raise ValueError("Duplicate, missing, divergent or out-of-order score frame")
        delta_ns = now_ns - previous[1] * 1_000_000
        if delta_ns < 0:
            raise ValueError("Clock moved backwards")
        latency = (delta_ns + 999_999) // 1_000_000
        peer.sequence = expected
        self.received[expected - 1] += 1
        self.hist[expected - 1][latency] += 1
        if self.received[expected - 1] == self.args.clients:
            emit(kind="round", round=expected, received=self.received[expected - 1],
                 connected=self.connected, maximumMs=max(self.hist[expected - 1]))
        if self.received[-1] == self.args.clients:
            self.completed.set()

    def report(self):
        try:
            import resource
            peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            # Linux ru_maxrss is KiB; macOS is bytes.
            if os.uname().sysname != "Darwin":
                peak *= 1024
        except (ImportError, AttributeError):
            peak = None
        return dict(kind="result", connected=self.connected, ready=self.ready,
                    received=self.received, errors=self.errors, examples=self.examples,
                    histograms=[dict(h) for h in self.hist], peakRssBytes=peak)


class Client(asyncio.Protocol):
    def __init__(self, state, port):
        self.state = state
        self.port = port
        self.transport = None
        self.buffer = b""
        self.upgraded = False
        self.sequence = 0
        self.acks = set()
        self.ready = asyncio.get_running_loop().create_future()
        self.key = base64.b64encode(secrets.token_bytes(16))

    def connection_made(self, transport):
        self.transport = transport
        self.state.peers.add(self)
        self.state.connected += 1
        headers = (
            f"GET /socket.io/?EIO=4&transport=websocket HTTP/1.1\r\n"
            f"Host: 127.0.0.1:{self.port}\r\n"
            "Upgrade: websocket\r\nConnection: Upgrade\r\n"
            "Sec-WebSocket-Version: 13\r\n"
        ).encode()
        transport.write(headers + b"Sec-WebSocket-Key: " + self.key + b"\r\n\r\n")

    def connection_lost(self, exc):
        self.state.peers.discard(self)
        self.state.connected -= 1
        if not self.state.stopping:
            self.state.error(f"Connection closed before completion: {exc}")
        if not self.ready.done():
            self.ready.set_exception(ConnectionError("Subscription disconnected"))

    def send(self, message, opcode=1):
        self.transport.write(masked_frame(message, opcode))

    def data_received(self, data):
        now_ns = time.time_ns()
        try:
            self.buffer += data
            if not self.upgraded:
                end = self.buffer.find(b"\r\n\r\n")
                if end < 0:
                    if len(self.buffer) > 16384:
                        raise ValueError("Oversized HTTP upgrade")
                    return
                header = self.buffer[:end].split(b"\r\n")
                headers = dict(
                    (a.strip().lower(), b.strip())
                    for line in header[1:] if b":" in line
                    for a, b in [line.split(b":", 1)]
                )
                accept = base64.b64encode(hashlib.sha1(self.key + GUID).digest())
                if b" 101 " not in header[0] or headers.get(b"sec-websocket-accept") != accept:
                    raise ValueError("WebSocket upgrade failed")
                self.upgraded = True
                self.buffer = self.buffer[end + 4:]
            while len(self.buffer) >= 2:
                first, second = self.buffer[0], self.buffer[1]
                length = second & 127
                header_len = 2
                if second & 128 or not first & 128 or first & 112:
                    raise ValueError("Unexpected masked, fragmented or compressed frame")
                if length == 126:
                    if len(self.buffer) < 4:
                        return
                    length = struct.unpack_from("!H", self.buffer, 2)[0]
                    header_len = 4
                elif length == 127:
                    if len(self.buffer) < 10:
                        return
                    length = struct.unpack_from("!Q", self.buffer, 2)[0]
                    header_len = 10
                if length > 1_048_576:
                    raise ValueError("Unexpected oversized frame")
                if len(self.buffer) < header_len + length:
                    return
                payload = self.buffer[header_len:header_len + length]
                self.buffer = self.buffer[header_len + length:]
                opcode = first & 15
                if opcode == 9:
                    self.send(payload, 10)
                elif opcode == 8:
                    self.transport.close()
                    return
                elif opcode == 1:
                    self.packet(payload, now_ns)
                elif opcode != 10:
                    raise ValueError("Unexpected WebSocket opcode")
        except Exception as error:
            self.state.error(error)
            self.transport.close()

    def packet(self, payload, now_ns):
        if payload.startswith(b"0"):
            self.send(b"40")
        elif payload == b"2":
            self.send(b"3")
        elif payload.startswith(b"40"):
            # Actual Nest @SubscribeMessage handlers, including room union
            # deduplication (each client joins BOTH rooms).
            self.send(b'421["score-list"]')
            self.send(b'422["watch",{"matchId":"sm-100000"}]')
        elif payload.startswith((b"431", b"432")):
            if not json.loads(payload[3:])[0].get("ok"):
                raise ValueError("Subscription rejected")
            self.acks.add(payload[2])
            if len(self.acks) == 2 and not self.ready.done():
                self.state.mark_ready()
                self.ready.set_result(True)
        elif payload.startswith(b'42["score-update",'):
            if not self.ready.done():
                raise ValueError("Update before subscriptions acknowledged")
            self.state.score(self, payload, now_ns)
        elif payload.startswith(b"44"):
            raise ValueError("Socket.IO namespace error")


async def main(args):
    state = State(args)
    loop = asyncio.get_running_loop()
    async def connect():
        client = Client(state, args.port)
        try:
            await asyncio.wait_for(
                loop.create_connection(lambda: client, "127.0.0.1", args.port),
                timeout=20,
            )
            await asyncio.wait_for(client.ready, timeout=30)
        except Exception as error:
            state.error(error)
            if client.transport:
                client.transport.close()

    try:
        # Bound handshakes to avoid an unrealistic single SYN burst and keep
        # all established connections alive while later batches open.
        for offset in range(0, args.clients, args.batch):
            await asyncio.gather(*(connect() for _ in range(min(args.batch, args.clients-offset))))
            if state.errors:
                raise RuntimeError(f"Connection failure: {state.examples}")
            if (offset // args.batch) % 4 == 0 or state.ready == args.clients:
                emit(kind="ramp", connected=state.connected, ready=state.ready)
        if state.connected != args.clients or state.ready != args.clients:
            raise RuntimeError("Not all clients simultaneously connected and subscribed")
        emit(kind="ready", connected=state.connected, ready=state.ready)
        await asyncio.wait_for(state.completed.wait(), args.timeout)
        # Remain connected until the parent has independently checked every
        # server-side room count. No reconnect or replacement of lost clients.
        command = await loop.run_in_executor(None, input)
        if command != "report":
            raise RuntimeError("Unexpected completion command")
        emit(**state.report())
        return 0 if not state.errors and state.connected == args.clients else 1
    except Exception as error:
        state.error(error)
        emit(**state.report())
        return 1
    finally:
        state.stopping = True
        for client in list(state.peers):
            client.transport.abort()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--clients", type=int, required=True)
    parser.add_argument("--updates", type=int, required=True)
    parser.add_argument("--batch", type=int, default=128)
    parser.add_argument("--timeout", type=int, default=180)
    args = parser.parse_args()
    raise SystemExit(asyncio.run(main(args)))
