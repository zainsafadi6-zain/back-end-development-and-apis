import express from "express";
import jwt from "jsonwebtoken";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { authenticate } from "./middleware/authenticate.js";
import { authorizeModification } from "./middleware/authorize.js";

// Load .env if dotenv is installed
try {
  await import("dotenv/config");
} catch {}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USERS_FILE = path.join(__dirname, "data", "users.json");
const WATCHLISTS_FILE = path.join(__dirname, "data", "watchlists.json");

const app = express();
app.use(express.json());

// ---------- file helpers ----------
function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function getUsers() {
  const data = readJSON(USERS_FILE);
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.users)) return data.users;
  return Object.values(data);
}

async function checkPassword(plain, stored) {
  if (typeof stored !== "string") return false;
  if (stored.startsWith("$2")) {
    for (const lib of ["bcrypt", "bcryptjs"]) {
      try {
        const bcrypt = (await import(lib)).default;
        return await bcrypt.compare(plain, stored);
      } catch {}
    }
    return false;
  }
  return plain === stored;
}

// Finds (or creates) the movie list for a user, whatever shape the file uses
function getWatchlist(data, userId) {
  const id = String(userId);
  let container = data;
  if (!Array.isArray(data) && Array.isArray(data.watchlists)) {
    container = data.watchlists;
  }

  if (Array.isArray(container)) {
    let entry = container.find((w) => String(w.userId) === id);
    if (!entry) {
      const user = getUsers().find((u) => String(u.id) === id);
      entry = { userId: user ? user.id : userId, movies: [] };
      container.push(entry);
    }
    if (!Array.isArray(entry.movies)) entry.movies = [];
    return { movies: entry.movies, view: entry };
  }

  if (!container[id]) container[id] = [];
  if (Array.isArray(container[id])) {
    return { movies: container[id], view: container[id] };
  }
  if (!Array.isArray(container[id].movies)) container[id].movies = [];
  return { movies: container[id].movies, view: container[id] };
}

function nextMovieId(data) {
  const all = [];
  const collect = (val) => {
    if (Array.isArray(val)) val.forEach(collect);
    else if (val && typeof val === "object") {
      if ("id" in val && ("title" in val || "name" in val)) all.push(val.id);
      Object.values(val).forEach(collect);
    }
  };
  collect(data);
  const nums = all.filter((x) => typeof x === "number");
  if (all.length > 0 && nums.length === all.length) {
    return Math.max(0, ...nums) + 1;
  }
  return crypto.randomUUID();
}

// ---------- auth ----------
app.post("/api/auth/login", async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required." });
  }

  const user = getUsers().find((u) => u.username === username);
  if (!user) {
    return res.status(401).json({ error: "Invalid credentials." });
  }

  const stored = user.password ?? user.passwordHash ?? user.hash;
  const ok = await checkPassword(password, stored);
  if (!ok) {
    return res.status(401).json({ error: "Invalid credentials." });
  }

  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  res.status(200).json({ token });
});

// ---------- watchlist ----------
app.get("/api/watchlist/:userId", authenticate, (req, res) => {
  const data = readJSON(WATCHLISTS_FILE);
  const { view } = getWatchlist(data, req.params.userId);
  res.status(200).json(view);
});

app.post(
  "/api/watchlist/:userId/movies",
  authenticate,
  authorizeModification,
  (req, res) => {
    const data = readJSON(WATCHLISTS_FILE);
    const { movies } = getWatchlist(data, req.params.userId);
    const movie = { id: nextMovieId(data), ...req.body };
    movies.push(movie);
    writeJSON(WATCHLISTS_FILE, data);
    res.status(201).json(movie);
  }
);

app.put(
  "/api/watchlist/:userId/movies/:movieId",
  authenticate,
  authorizeModification,
  (req, res) => {
    const data = readJSON(WATCHLISTS_FILE);
    const { movies } = getWatchlist(data, req.params.userId);
    const movie = movies.find((m) => String(m.id) === String(req.params.movieId));
    if (!movie) {
      return res.status(404).json({ error: "Movie not found." });
    }
    Object.assign(movie, req.body, { id: movie.id });
    writeJSON(WATCHLISTS_FILE, data);
    res.status(200).json(movie);
  }
);

app.delete(
  "/api/watchlist/:userId/movies/:movieId",
  authenticate,
  authorizeModification,
  (req, res) => {
    const data = readJSON(WATCHLISTS_FILE);
    const { movies } = getWatchlist(data, req.params.userId);
    const index = movies.findIndex((m) => String(m.id) === String(req.params.movieId));
    if (index === -1) {
      return res.status(404).json({ error: "Movie not found." });
    }
    const [removed] = movies.splice(index, 1);
    writeJSON(WATCHLISTS_FILE, data);
    res.status(200).json({ message: "Movie removed.", movie: removed });
  }
);

// ---------- start ----------
const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

export default app;