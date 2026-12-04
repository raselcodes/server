
import "dotenv/config";
import dns from "node:dns";
import express from "express";
import cors from "cors";
import { MongoClient, ObjectId } from "mongodb";
import { createRemoteJWKSet, jwtVerify } from "jose";

// Fix MongoDB SRV DNS resolution
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const app = express();
const CLIENT = process.env.CLIENT_URL;

app.use(cors({ origin: CLIENT }));
app.use(express.json());

const mongo = new MongoClient(process.env.MONGODB_URI);
const db = mongo.db();

const events = db.collection("events");
const joins = db.collection("joins");

// BetterAuth JWT public keys
const JWKS = createRemoteJWKSet(
  new URL(`${CLIENT}/api/auth/jwks`)
);

// Authentication middleware
const verify = async (req, res, next) => {
  try {
    const token = (req.headers.authorization || "").replace(
      "Bearer ",
      ""
    );

    if (!token) {
      return res.status(401).json({
        message: "Login required",
      });
    }

    const { payload } = await jwtVerify(token, JWKS, {
      issuer: CLIENT,
    });

    req.user = {
      email: payload.email,
      name: payload.name,
    };

    next();
  } catch {
    res.status(401).json({
      message: "Invalid or expired token",
    });
  }
};

// Today's date
const today = () => new Date().toISOString().slice(0, 10);

// ObjectId validation
const oid = (id) =>
  ObjectId.isValid(id) ? new ObjectId(id) : null;

// Clean event data
const clean = (b) => ({
  title: String(b.title || "").trim(),
  description: String(b.description || "").trim(),
  eventType: b.eventType,
  thumbnail: String(b.thumbnail || "").trim(),
  location: String(b.location || "").trim(),
  eventDate: b.eventDate,
});

// Validate event
const valid = (e) =>
  e.title &&
  e.description &&
  e.eventType &&
  e.thumbnail &&
  e.location &&
  e.eventDate >= today();

// Get all upcoming events
app.get("/events", async (req, res) => {
  const { type, search, limit } = req.query;

  const q = {
    eventDate: {
      $gte: today(),
    },
  };

  if (type) {
    q.eventType = type;
  }

  if (search) {
    q.title = {
      $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
  }

  let cur = events.find(q).sort({
    eventDate: 1,
  });

  if (limit) {
    cur = cur.limit(Number(limit));
  }

  res.json(await cur.toArray());
});

// Get event by ID
app.get("/events/:id", async (req, res) => {
  const id = oid(req.params.id);

  const e = id && (await events.findOne({ _id: id }));

  if (!e) {
    return res.status(404).json({
      message: "Event not found",
    });
  }

  e.joinedCount = await joins.countDocuments({
    eventId: req.params.id,
  });

  res.json(e);
});

// Create event
app.post("/events", verify, async (req, res) => {
  const e = clean(req.body);

  if (!valid(e)) {
    return res.status(400).json({
      message:
        "All fields are required and the date must be in the future",
    });
  }

  const r = await events.insertOne({
    ...e,
    creatorEmail: req.user.email,
    creatorName: req.user.name,
    createdAt: new Date(),
  });

  res.status(201).json({
    _id: r.insertedId,
  });
});

// Get events created by current user
app.get("/my-events", verify, async (req, res) => {
  res.json(
    await events
      .find({
        creatorEmail: req.user.email,
      })
      .sort({ eventDate: 1 })
      .toArray()
  );
});

// Update event
app.put("/events/:id", verify, async (req, res) => {
  const e = clean(req.body);

  if (!valid(e)) {
    return res.status(400).json({
      message:
        "All fields are required and the date must be in the future",
    });
  }

  const r = await events.updateOne(
    {
      _id: oid(req.params.id),
      creatorEmail: req.user.email,
    },
    {
      $set: e,
    }
  );

  if (!r.matchedCount) {
    return res.status(403).json({
      message: "You can only edit your own events",
    });
  }

  res.json({ ok: true });
});

// Delete event
app.delete("/events/:id", verify, async (req, res) => {
  const r = await events.deleteOne({
    _id: oid(req.params.id),
    creatorEmail: req.user.email,
  });

  if (!r.deletedCount) {
    return res.status(403).json({
      message: "You can only delete your own events",
    });
  }

  await joins.deleteMany({
    eventId: req.params.id,
  });

  res.json({ ok: true });
});

// Join an event
app.post("/events/:id/join", verify, async (req, res) => {
  const id = oid(req.params.id);

  const e = id && (await events.findOne({ _id: id }));

  if (!e) {
    return res.status(404).json({
      message: "Event not found",
    });
  }

  if (e.eventDate < today()) {
    return res.status(400).json({
      message: "This event has already passed",
    });
  }

  if (
    await joins.findOne({
      eventId: req.params.id,
      userEmail: req.user.email,
    })
  ) {
    return res.status(409).json({
      message: "You have already joined this event",
    });
  }

  await joins.insertOne({
    eventId: req.params.id,
    userEmail: req.user.email,
    userName: req.user.name,

    event: {
      title: e.title,
      thumbnail: e.thumbnail,
      location: e.location,
      eventType: e.eventType,
    },

    eventDate: e.eventDate,
    joinedAt: new Date(),
  });

  res.status(201).json({ ok: true });
});

// Get joined events
app.get("/joined", verify, async (req, res) => {
  res.json(
    await joins
      .find({
        userEmail: req.user.email,
      })
      .sort({ eventDate: 1 })
      .toArray()
  );
});

// Get statistics
app.get("/stats", async (_, res) => {
  const [total, upcoming, joined] = await Promise.all([
    events.countDocuments(),

    events.countDocuments({
      eventDate: {
        $gte: today(),
      },
    }),

    joins.countDocuments(),
  ]);

  res.json({
    total,
    upcoming,
    joined,
  });
});

// Home route
app.get("/", (_, res) => {
  res.json({
    status: "Social Development Events API running",
  });
});

// Server port
const port = process.env.PORT || 5000;

// Connect MongoDB and start server
await mongo.connect();

console.log("Connected to MongoDB");

if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log("API on " + port);
  });
}

export default app;
