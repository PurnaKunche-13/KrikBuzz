import { sourceFor } from './data-mode';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { WebSocket, WebSocketServer } from 'ws';
import type { Server } from 'node:http';
import { Db } from './db';
import { PublicReads } from './runtime';
import { wireBall } from './contract-rules';
type Peer = {
  ws: WebSocket;
  matchId: string;
  seq: number;
  replaying: boolean;
  pending: Map<number, any>;
  alive: boolean;
};
@Injectable()
export class NativeHub implements OnModuleDestroy {
  private server?: WebSocketServer;
  private timer?: NodeJS.Timeout;
  private heartbeats?: NodeJS.Timeout;
  private reads = new PublicReads(512);
  private rooms = new Map<string, Set<Peer>>();
  constructor(private db: Db) {}
  attach(http: Server) {
    const server = (this.server = new WebSocketServer({
      noServer: true,
      maxPayload: 4096,
      perMessageDeflate: false,
    }));
    http.on('upgrade', (req, socket, head) => {
      let url: URL;
      try {
        url = new URL(req.url || '/', 'http://localhost');
      } catch {
        return;
      }
      if (url.pathname !== '/ws') return;
      const matchId = url.searchParams.get('matchId') || '',
        raw = url.searchParams.get('since') ?? '0',
        since = Number(raw);
      if (
        !/^[\w-]{1,100}$/.test(matchId) ||
        !/^\d+$/.test(raw) ||
        !Number.isSafeInteger(since)
      ) {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      server.handleUpgrade(req, socket, head, (ws) => this.join(ws, matchId, since));
    });
    // Recover a lost last event as well as gaps. Share the head query per room.
    this.timer = setInterval(() => {
      for (const [id, peers] of this.rooms) {
        void this.db.match
          .findFirst({ where: { id, source: sourceFor(id) }, select: { sequence: true } })
          .then((m) => {
            if (m)
              for (const p of peers)
                if (p.seq < m.sequence && !p.replaying) void this.catchup(p);
          })
          .catch(() => {});
      }
    }, 1000);
    this.heartbeats = setInterval(() => {
      for (const peers of this.rooms.values()) {
        for (const p of peers) {
          if (!p.alive) {
            p.ws.terminate();
            continue;
          }
          p.alive = false;
          p.ws.ping();
        }
      }
    }, 20000);
  }
  private join(ws: WebSocket, matchId: string, seq: number) {
    const p: Peer = {
      ws,
      matchId,
      seq,
      replaying: true,
      pending: new Map(),
      alive: true,
    };
    const room = this.rooms.get(matchId) || new Set<Peer>();
    this.rooms.set(matchId, room);
    room.add(p);
    ws.on('pong', () => (p.alive = true));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      room.delete(p);
      if (!room.size) this.rooms.delete(matchId);
    });
    // Join BEFORE reading storage, buffer events arriving during replay.
    void this.catchup(p, true);
  }
  private send(p: Peer, value: any) {
    if (p.ws.readyState !== WebSocket.OPEN) return false;
    if (p.ws.bufferedAmount > 2 * 1024 * 1024) {
      p.ws.close(1013, 'Reconnect with last sequence');
      return false;
    }
    p.ws.send(typeof value === 'string' ? value : JSON.stringify(value));
    return true;
  }
  private ball(p: Peer, event: any, serialized?: string) {
    if (event.sequence <= p.seq) return;
    if (event.sequence !== p.seq + 1 || !this.send(p, serialized ?? wireBall(event)))
      return false;
    p.seq = event.sequence;
    return true;
  }
  private async catchup(p: Peer, initial = false) {
    if (!initial && p.replaying) return;
    p.replaying = true;
    try {
      const m = await this.reads.read('head:' + p.matchId + ':' + p.seq, 30, () =>
        this.db.match.findFirst({
          where: { id: p.matchId, source: sourceFor(p.matchId) },
          select: { sequence: true },
        }),
      );
      if (!m || p.seq > m.sequence) {
        p.ws.close(1008, 'Invalid match or cursor');
        return;
      }
      // Bounded batches with an ordered cursor. A concurrent publication is buffered.
      while (p.ws.readyState === WebSocket.OPEN) {
        const rows = await this.reads.read(
          'replay:' + p.matchId + ':' + p.seq + ':' + m.sequence,
          200,
          () =>
            this.db.ballEvent.findMany({
              where: { matchId: p.matchId, sequence: { gt: p.seq, lte: m.sequence } },
              orderBy: { sequence: 'asc' },
              take: 200,
            }),
        );
        for (const row of rows) {
          if (!this.ball(p, row, JSON.stringify({ ...wireBall(row), replay: true }))) {
            p.ws.close(1013, 'Replay gap or backpressure');
            return;
          }
        }
        if (p.seq >= m.sequence) break;
        if (!rows.length) {
          p.ws.close(1013, 'History gap');
          return;
        }
      }
      for (const [seq, row] of [...p.pending].sort((a, b) => a[0] - b[0])) {
        if (seq <= p.seq) {
          p.pending.delete(seq);
          continue;
        }
        if (!this.ball(p, row)) break;
        p.pending.delete(seq);
      }
    } catch {
      p.ws.close(1011, 'Replay unavailable');
    } finally {
      p.replaying = false;
    }
    if (!p.pending.size && p.ws.readyState === WebSocket.OPEN)
      this.send(p, { type: 'replay_complete', seq: p.seq });
    if (p.pending.size && p.ws.readyState === WebSocket.OPEN) {
      // Only DB-committed events are published. Retry a transient gap without a busy loop.
      setTimeout(() => {
        if (!p.replaying && p.ws.readyState === WebSocket.OPEN) void this.catchup(p);
      }, 100);
    }
  }
  broadcast(event: any) {
    const serialized = JSON.stringify(wireBall(event));
    for (const p of this.rooms.get(event.matchId) || []) {
      if (event.sequence <= p.seq) continue;
      if (!p.replaying && event.sequence === p.seq + 1) {
        this.ball(p, event, serialized);
        continue;
      }
      p.pending.set(event.sequence, event);
      if (p.pending.size > 2000) {
        p.ws.close(1013, 'Reconnect with last sequence');
        continue;
      }
      if (!p.replaying) void this.catchup(p);
    }
  }
  message(matchId: string, value: any) {
    const serialized = JSON.stringify(value);
    for (const p of this.rooms.get(matchId) || []) this.send(p, serialized);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.heartbeats) clearInterval(this.heartbeats);
    for (const peers of this.rooms.values()) for (const p of peers) p.ws.terminate();
    this.server?.close();
  }
}
