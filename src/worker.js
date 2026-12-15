import { DurableObject } from "cloudflare:workers";

const J = (o, s = 200, h = {}) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...h },
  });
const rid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
const okImg = (s) => typeof s === "string" && s.startsWith("data:image/jpeg;base64,") && s.length < 200000;
const shuffle = (a) => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Worker รับเฉพาะ /api/* (ตั้ง run_worker_first ไว้ใน wrangler.jsonc) แล้วส่งต่อให้ Durable Object ตัวเดียว
export default {
  async fetch(req, env) {
    return env.GAME.get(env.GAME.idFromName("main")).fetch(req);
  },
};

export class Game extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, token TEXT, name TEXT, pic TEXT, gift TEXT, t INTEGER, v INTEGER)"
    );
    this.sql.exec("CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)");
  }

  getGame() {
    const r = this.sql.exec("SELECT v FROM kv WHERE k='game'").toArray()[0];
    if (!r) return null;
    const g = JSON.parse(r.v);
    if (g.called === undefined) { g.called = g.step; g.callAt = g.at; g.openAt = g.at; }
    return g;
  }
  setGame(g) {
    if (g) this.sql.exec("INSERT OR REPLACE INTO kv VALUES('game',?)", JSON.stringify(g));
    else this.sql.exec("DELETE FROM kv WHERE k='game'");
  }

  async fetch(req) {
    const p = new URL(req.url).pathname, m = req.method;
    if (p === "/api/state" && m === "GET") return this.state();
    let mm = p.match(/^\/api\/img\/([a-z0-9]+)\/(pic)$/);
    if (mm && m === "GET") return this.img(mm[1], mm[2]);
    if (p === "/api/register" && m === "POST") return this.register(await req.json().catch(() => null));
    if (p === "/api/open" && m === "POST") return this.open(await req.json().catch(() => ({})), req.headers.get("x-host-key"));

    if (p.startsWith("/api/host/")) {
      const key = this.env.HOST_KEY;
      if (!key) return J({ error: "ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ HOST_KEY ໃນ Cloudflare" }, 503);
      if (req.headers.get("x-host-key") !== key) return J({ error: "ລະຫັດພິທີກອນບໍ່ຖືກຕ້ອງ" }, 401);
      if (p === "/api/host/check") return J({ ok: true });
      if (p === "/api/host/start" && m === "POST") return this.start();
      if (p === "/api/host/next" && m === "POST") return this.next();
      if (p === "/api/host/reset" && m === "POST") {
        this.setGame(null);
        return J({ ok: true });
      }
      mm = p.match(/^\/api\/host\/player\/([a-z0-9]+)$/);
      if (mm && m === "DELETE") {
        if (this.getGame()) return J({ error: "ເກມເລີ່ມແລ້ວ ຕ້ອງລ້າງເກມກ່ອນ" }, 409);
        this.sql.exec("DELETE FROM players WHERE id=?", mm[1]);
        return J({ ok: true });
      }
    }
    return J({ error: "not found" }, 404);
  }

  // ส่งเฉพาะผลที่เฉลยแล้ว (ไม่ส่งผลล่วงหน้า) รูปโหลดแยกผ่าน /api/img เพื่อให้ polling เบา
  state() {
    const rows = this.sql.exec("SELECT id,name,v FROM players ORDER BY t").toArray();
    const g = this.getGame();
    return J({
      players: rows.map((r) => ({ id: r.id, name: r.name, v: r.v })),
      game: g && {
        step: g.step,
        called: g.called,
        total: g.order.length,
        current: g.called > g.step ? g.order[g.step] : null,
        callAge: Date.now() - g.callAt,
        openAge: Date.now() - g.openAt,
        revealed: g.order.slice(0, g.step).map((x) => ({ g: x, o: g.assign[x] })),
      },
    });
  }

  img(id, which) {
    const col = "pic";
    const r = this.sql.exec(`SELECT ${col} AS d FROM players WHERE id=?`, id).toArray()[0];
    if (!r) return new Response("", { status: 404 });
    const bin = Uint8Array.from(atob(r.d.split(",")[1]), (c) => c.charCodeAt(0));
    return new Response(bin, {
      headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" },
    });
  }

  register(b) {
    if (!b) return J({ error: "ຂໍ້ມູນບໍ່ຖືກຕ້ອງ" }, 400);
    const name = String(b.name || "").trim().slice(0, 30);
    if (!name) return J({ error: "ໃສ່ຊື່ກ່ອນ" }, 400);
    if (b.pic && !okImg(b.pic)) return J({ error: "ຮູບບໍ່ຖືກຕ້ອງ" }, 400);
    const now = Date.now();

    const own = b.id && b.token ? this.sql.exec("SELECT token FROM players WHERE id=?", String(b.id)).toArray()[0] : null;
    if (own && own.token === b.token) {
      this.sql.exec(
        "UPDATE players SET name=?, pic=COALESCE(?,pic), v=? WHERE id=?",
        name, b.pic || null, now, String(b.id)
      );
      return J({ id: b.id, token: b.token });
    }

    if (!b.pic) return J({ error: "ຕ້ອງມີຮູບຂອງຕົນເອງ" }, 400);
    if (this.sql.exec("SELECT COUNT(*) AS c FROM players").toArray()[0].c >= 80) return J({ error: "ຜູ້ເຂົ້າຮ່ວມເຕັມແລ້ວ" }, 409);
    const g = this.getGame();
    if (g && g.step >= g.order.length) return J({ error: "ເກມຈົບແລ້ວ ລົງທະບຽນເພີ່ມບໍ່ໄດ້" }, 409);
    const id = rid(), token = rid() + rid();
    this.sql.exec("INSERT INTO players VALUES(?,?,?,?,?,?,?)", id, token, name, b.pic, "", now, now);
    if (g) {
      this.addToGame(g, id);
      return J({ id, token, joined: true });
    }
    return J({ id, token });
  }

  // คนที่ลงทะเบียนหลังเริ่มเกม: แทรกเข้าในวงตรงตำแหน่งสุ่ม "หลังคนที่ยังไม่ได้เปิดกล่อง" (i ตั้งแต่ step ถึงคนสุดท้าย)
  // คนก่อนหน้าจะได้ของขวัญของคนใหม่ และคนใหม่ได้ของขวัญของคนถัดไปในวงเดิม ผลที่เฉลยไปแล้วไม่เปลี่ยน และไม่มีใครได้ของตัวเอง
  addToGame(g, id) {
    const n = g.order.length;
    const i = g.step + Math.floor(Math.random() * (n - g.step));
    const prev = g.order[i], next = g.order[(i + 1) % n];
    g.order.splice(i + 1, 0, id);
    g.assign[prev] = id;
    g.assign[id] = next;
    this.setGame(g);
  }

  start() {
    if (this.getGame()) return J({ error: "ເກມເລີ່ມໄປແລ້ວ" }, 409);
    const ids = this.sql.exec("SELECT id FROM players ORDER BY t").toArray().map((r) => r.id);
    if (ids.length < 3) return J({ error: "ຕ້ອງມີຢ່າງໜ້ອຍ 3 ຄົນ" }, 400);
    // วงกลมเดียว: คนที่ i ได้ของขวัญของคนที่ i+1 และคนสุดท้ายได้ของคนแรก (ไม่มีใครได้ของตัวเอง)
    const order = shuffle(ids);
    const assign = {};
    order.forEach((x, i) => (assign[x] = order[(i + 1) % order.length]));
    this.setGame({ assign, order, step: 0, called: 0, callAt: Date.now(), openAt: 0 });
    return J({ ok: true });
  }

  // พิธีกรเรียกคิวคนต่อไป
  next() {
    const g = this.getGame();
    if (!g) return J({ error: "ຍັງບໍ່ໄດ້ເລີ່ມເກມ" }, 409);
    if (g.called > g.step) return J({ error: "ລໍເຈົ້າຂອງຄິວເປີດກ່ອງກ່ອນ" }, 409);
    if (g.called < g.order.length) {
      g.called++; // คิวแรก = สุ่ม, คิวต่อไป = เจ้าของของขวัญที่เพิ่งได้
      g.callAt = Date.now();
      this.setGame(g);
    }
    return J({ ok: true });
  }

  // เจ้าของคิวกดเปิดกล่องเอง (ใช้ id+token) หรือพิธีกรกดแทน (ใช้ x-host-key)
  open(b, key) {
    const g = this.getGame();
    if (!g || g.called <= g.step) return J({ error: "ຍັງບໍ່ຮອດຄິວເປີດກ່ອງ" }, 409);
    const cur = g.order[g.step];
    const host = !!this.env.HOST_KEY && key === this.env.HOST_KEY;
    let mine = false;
    if (!host && b && b.id === cur && b.token) {
      const r = this.sql.exec("SELECT token FROM players WHERE id=?", cur).toArray()[0];
      mine = !!r && r.token === b.token;
    }
    if (!host && !mine) return J({ error: "ຍັງບໍ່ຮອດຄິວຂອງເຈົ້າ" }, 403);
    g.step++;
    g.openAt = Date.now();
    this.setGame(g);
    return J({ ok: true });
  }
}
