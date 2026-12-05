import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Log every request so you can see the tests arriving
app.use((req, res, next) => {
  console.log(req.method, req.url);
  next();
});

app.use(cors({ optionsSuccessStatus: 200 }));
app.use("/public", express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "views", "index.html"));
});

function sendTimestamp(req, res) {
  const dateParam = req.params.date;
  let date;

  if (!dateParam) {
    // No date given: use the current time
    date = new Date();
  } else if (/^-?\d+$/.test(dateParam)) {
    // Only digits: treat it as a Unix timestamp in milliseconds
    date = new Date(Number(dateParam));
  } else {
    // Anything else: let new Date() parse it
    date = new Date(dateParam);
  }

  if (isNaN(date.getTime())) {
    return res.json({ error: "Invalid Date" });
  }

  res.json({
    unix: date.getTime(),
    utc: date.toUTCString()
  });
}

app.get("/api", sendTimestamp);
app.get("/api/:date", sendTimestamp);

const PORT = 8000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});